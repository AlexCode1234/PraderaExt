/**
 * Animador por escena (2026-11-21, queja «salen casi todos iguales, fondo corredizo, sin dinamismo»):
 *  1. Sin navegador: storyboard de acción del Director de arte (validación, ≥ 60 % de las escenas), capa de texto, paleta y zonas comunes, animación EN PARALELO
 *     con tope 4 (la que falla queda como texto), el Director de tres roles con el animador, cupo/429 compartido, y la regla «movimiento-real» (pura + hoja).
 *  2. Con el Chrome del motor: la caja rechaza la animación que tapa la zona del texto; la capa de texto cae en su franja; «movimiento-real» separa una escena
 *     animada de una tarjeta de texto con cámara.
 */
import { strict as assert } from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { catalogo, validarGuion, imagenesDe, imagenesFondo, type Guion } from "../src/runner/guion";
import { escribirPng, leerPng, type ImagenRGBA } from "../src/runner/collageRecorte";
import { prepararSujetos, medirSujeto, modoImagenFondo } from "../src/runner/imagenCapas";
import { validarArte, recursosTrasAnimar, dirigirPorRoles, rolVideoDeFalla, type PlanGuionista, type EscalerasRoles } from "../src/runner/directorRoles";
import { rolDeFalla, type NivelDirector, type PlanDireccion } from "../src/runner/director";
import { armarMetricas } from "../src/runner/hoja";
import { probeGuiones } from "../src/runner/video";
import { asignarEscalera, nuevoCupo } from "../src/runner/tripulacion";
import { huellaDe } from "../src/runner/huellaVisual";
import * as AN from "../media/video/pradera-analisis.js";
import {
  validarAccion, accionesRequeridas, animarEscena, pedidoDeSpec, medidaDeHoja, descripcionMedida, type HojaOjo, type SpecSimulacion, capaDeTexto, paletaDeGuion, zonasDeAspecto, mapaConTope, animarEscenas, promptUsuarioSimulacion, escribirSimulacion, abrirValidador,
  EJEMPLO_PARTICULAS, EJEMPLO_PONG, ANIMADOR_CONCURRENCIA, TRAZO_ANIMACION, type AccionEscena, type PedidoSimulacion, type ResultadoSimulacion,
} from "../src/runner/simulacion";

const cat = catalogo();
const acc = (sujeto: string, extra: Partial<AccionEscena> = {}): AccionEscena => ({ sujeto, que_hace: "se arma pieza por pieza en el centro", momento_clave: "la última pieza encaja y brilla", estilo: "2d", ...extra });

test("acción: sujeto concreto, qué hace y momento clave; el texto, el fondo o la cámara NO son sujeto; 3 de 5 (el 60 %)", () => {
  const er: string[] = [];
  assert.deepEqual(validarAccion({ sujeto: "una red de neuronas", que_hace: "se enciende de a poco", momento_clave: "toda la red late junta", estilo: "3d" }, "e1", er), { sujeto: "una red de neuronas", que_hace: "se enciende de a poco", momento_clave: "toda la red late junta", estilo: "3d" });
  assert.deepEqual(er, []);
  for (const s of ["texto", "el titular", "Fondo", "la cámara", "cifras", ""]) { const e2: string[] = []; assert.equal(validarAccion({ sujeto: s, que_hace: "se mueve mucho rato", momento_clave: "algo cambia al final" }, "e", e2), undefined, s); assert.match(e2.join(), /CONCRETO/, s); }
  const e3: string[] = []; validarAccion({ sujeto: "un engranaje", que_hace: "gira", momento_clave: "x", estilo: "4d" }, "e", e3);
  assert.equal(e3.length, 3, e3.join("|"));
  assert.equal(validarAccion(undefined, "e", []), undefined);
  assert.deepEqual([accionesRequeridas(5, 1), accionesRequeridas(5, 0), accionesRequeridas(4, 1), accionesRequeridas(6, 1), accionesRequeridas(3, 1)], [3, 3, 3, 4, 2]);
});

const g5: PlanGuionista = { titulo: "Minicerebros", musica: { genero: "lofi", energia: "media", descripcion: "" }, datosDuros: [], beats: [
  { n: 1, rol: "gancho", voz: "En un laboratorio, un minicerebro aprende a resolver un problema", intencion: "vemos un tejido vivo que reacciona a una señal" },
  { n: 2, rol: "desarrollo", voz: "Son organoides hechos con células humanas", intencion: "células que se juntan hasta formar una esfera" },
  { n: 3, rol: "desarrollo", voz: "Reciben un pulso eléctrico cuando fallan", intencion: "un pulso que viaja por la esfera y la corrige" },
  { n: 4, rol: "desarrollo", voz: "Y con el tiempo fallan menos", intencion: "una línea que baja intento a intento" },
  { n: 5, rol: "cierre", voz: "Sigue la noticia completa en el enlace", intencion: "llamado a la acción grande y claro" }] };
const esc5 = (acciones: Array<AccionEscena | undefined>) => JSON.stringify({ estilo: "neon", direccion: { paleta: { fondo: "#0c0a1e", texto: "#f5f1ff", acento: "#39d0ff", acento2: "#ff4d6d" } }, escenas: [
  { beat: 1, recurso: "tipografia", formato: "gancho", datos: { frase: "Un cerebro *aprende*" } },
  { beat: 2, recurso: "pieza", formato: "lamina", datos: { zonas: [{ titulo: "Células", texto: "sueltas" }, { titulo: "Esfera", texto: "organoide" }] } },
  { beat: 3, recurso: "pieza", formato: "terminal", datos: { titulo: "~/organoide", lineas: [{ texto: "pulso --corrige" }, { texto: "error: 12 %", prompt: false }] } },
  { beat: 4, recurso: "tipografia", formato: "bloque", datos: { texto: "Falla *menos*" } },
  { beat: 5, recurso: "tipografia", formato: "cta", datos: { texto: "Lee más", accion: "Ver" } }].map((x, i) => (acciones[i] ? { ...x, accion: acciones[i] } : x)) });

/** Plan de arte con VARIEDAD (lo que el plan de arte ya anticipa): escena 1 de texto, 2 y 3 animadas, 4 con «mundo» (cuenta como acción cubierta y no se anima) y el cta. */
const escMix = (acciones: Array<AccionEscena | undefined>) => { const j = JSON.parse(esc5([undefined, acciones[1], acciones[2], undefined])); j.escenas[3] = { ...j.escenas[3], mundo: { tipo: "noir" } }; return JSON.stringify(j); };

test("Director de arte con animador: exige el storyboard (4 de 5 con acción, sin contar el cta) y lo deja en cada escena; sin animador no lo exige", () => {
  const cuatro = [acc("tejido vivo"), acc("células sueltas"), acc("pulso eléctrico"), acc("línea de errores")];
  const ok = validarArte(escMix([undefined, acc("células sueltas"), acc("pulso eléctrico"), undefined]), { cat, guionista: g5, imagenesLocales: false, storyboard: true });
  assert.equal(ok.ok, true, ok.errores.join("|")); assert.equal(ok.valor!.escenas[2].accion!.sujeto, "pulso eléctrico"); assert.equal(ok.valor!.escenas[4].accion, undefined);
  const tres = validarArte(esc5([acc("tejido vivo"), undefined, undefined, acc("línea de errores")]), { cat, guionista: g5, imagenesLocales: false, storyboard: true });
  assert.equal(tres.ok, false); assert.match(tres.errores.join(" "), /2 de 5 escenas traen «accion».*hacen falta 3.*sin acción 2, 3/);
  const generico = validarArte(esc5([acc("tejido vivo"), acc("el texto"), acc("pulso eléctrico"), acc("línea de errores")]), { cat, guionista: g5, imagenesLocales: false, storyboard: true });
  assert.equal(generico.ok, false); assert.match(generico.errores.join(" "), /escenas\[2\]: «accion.sujeto» debe ser algo CONCRETO/);
  assert.equal(validarArte(esc5([]), { cat, guionista: g5, imagenesLocales: false }).ok, true, "sin animador, como antes");
});

test("capa de texto: un dato va como cifra grande con su etiqueta, una frase corta como titular cinético, lo largo o la lámina como rótulo", () => {
  assert.deepEqual(capaDeTexto("contador", { valor: 800000, sufijo: " neuronas", etiqueta: "en un chip" }), { capa: "dato", valor: "800000 neuronas", rotulo: "en un chip" });
  assert.deepEqual(capaDeTexto("dato", { valor: "1 %", texto: "de lo que hace un cerebro" }), { capa: "dato", valor: "1 %", rotulo: "de lo que hace un cerebro" });
  assert.deepEqual(capaDeTexto("gancho", { frase: "Un cerebro *aprende*" }), { capa: "titular", rotulo: "Un cerebro *aprende*" });
  assert.equal(capaDeTexto("bloque", { texto: "Esta frase tiene bastante más de siete palabras para un titular" }).capa, "rotulo");
  assert.deepEqual(capaDeTexto("lamina", { zonas: [{ texto: "Células" }, { texto: "Esfera" }] }), { capa: "rotulo", rotulo: "Células" });
});

test("coherencia: la paleta es la del estilo con la dirección encima; las zonas libres caen dentro de la zona segura y no se tocan", () => {
  const p = paletaDeGuion({ estilo: "neon", direccion: { paleta: { fondo: "#0c0a1e", acento: "#39d0ff" } } as never }, cat);
  assert.equal(p.fondo, "#0c0a1e"); assert.equal(p.acento, "#39d0ff"); assert.equal(p.texto, cat.estilos.neon.paleta.texto); assert.deepEqual(Object.keys(p).sort(), ["acento", "acento2", "fondo", "tarjeta", "tenue", "texto"]);
  for (const [asp, red] of [["9:16", "reels"], ["9:16", "generico"], ["16:9", "generico"], ["1:1", "generico"]] as const) {
    const z = zonasDeAspecto(asp, red);
    assert.ok(z.texto.y + z.texto.h < z.subtitulos.y, `${asp}: el texto arriba y el subtítulo abajo no se tocan`);
    assert.ok(z.texto.x >= 0 && z.texto.x + z.texto.w <= z.W && z.texto.y >= 50, `${asp}: dentro del cuadro y bajo el margen superior`);
    assert.ok(z.subtitulos.y - (z.texto.y + z.texto.h) > z.H * 0.28, `${asp}: queda una banda grande para el sujeto (${z.subtitulos.y - (z.texto.y + z.texto.h)} de ${z.H})`);
  }
});

/** Plan de 5 escenas ya validado (4 tarjetas + cta) para el animador. */
const plan5 = (): PlanDireccion => ({ titulo: "x", imagenes: [], musica: { genero: "lofi", energia: "media", descripcion: "" }, guion: validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", direccion: { paleta: { fondo: "#0c0a1e", texto: "#f5f1ff", acento: "#39d0ff", acento2: "#ff4d6d" } }, escenas: [
  { formato: "gancho", dur: 5, camara: "acercar", datos: { frase: "Un cerebro *aprende*" }, voz: "Un minicerebro aprende" },
  { formato: "contador", dur: 5, camara: "paralaje", datos: { valor: 800000, etiqueta: "neuronas en el chip" } },
  { formato: "bloque", dur: 5, camara: "izquierda", datos: { texto: "Un pulso lo *corrige*" } },
  { formato: "bloque", dur: 5, camara: "alejar", datos: { texto: "Falla *menos*" } },
  { formato: "cta", dur: 3, datos: { texto: "Lee más", accion: "Ver" } }] }, cat).guion! });
const ok = (codigo = EJEMPLO_PARTICULAS): ResultadoSimulacion => ({ ok: true, codigo, errores: [], llamadas: 1, rechazos: [], nivel: "claude-opus-5-5" });

test("animador: una llamada por escena con acción, EN PARALELO con tope 4; la que no valida queda como texto; las animadas pierden cámara y sub-planos y llevan su texto como capa", async () => {
  const p = plan5(), pedidos: PedidoSimulacion[] = [];
  let vuelo = 0, max = 0;
  const escribir = async (q: PedidoSimulacion): Promise<ResultadoSimulacion> => {
    pedidos.push(q); vuelo++; max = Math.max(max, vuelo); await new Promise(r => setTimeout(r, 30)); vuelo--;
    return q.escena === 3 ? { ok: false, errores: ["La simulación está quieta"], llamadas: 3, rechazos: ["simulacion/opus intento 3: quieta"] } : ok();
  };
  const r = await animarEscenas(p, [acc("tejido vivo"), acc("contador de neuronas"), acc("pulso eléctrico"), acc("línea de errores"), acc("botón")], escribir, { cat });
  assert.equal(pedidos.length, 4, "el cta no se anima"); assert.equal(max, 4, "las 4 a la vez"); assert.equal(r.simultaneas, 4);
  assert.deepEqual(r.animadas, [1, 2, 4]); assert.deepEqual(r.cayeron, [3]); assert.equal(r.llamadas, 6);
  assert.deepEqual(p.guion.escenas.map(e => e.formato), ["simulacion", "simulacion", "bloque", "simulacion", "cta"]);
  assert.equal(p.guion.escenas[2].camara, "izquierda", "la que cayó queda intacta (con su cámara)");
  const e1 = p.guion.escenas[0], e2 = p.guion.escenas[1];
  assert.equal(e1.camara, undefined); assert.equal(e1.planos, false); assert.equal(e1.voz, "Un minicerebro aprende");
  assert.deepEqual([e1.datos.capa, e1.datos.rotulo], ["titular", "Un cerebro *aprende*"]); assert.deepEqual([e2.datos.capa, e2.datos.valor, e2.datos.rotulo], ["dato", "800000", "neuronas en el chip"]);
  assert.match(String(e1.datos.idea), /^tejido vivo: se arma/);
  assert.equal(validarGuion(p.guion, cat).ok, true);
  // lo que comparten: misma paleta, mismo trazo y las mismas zonas para todas
  assert.ok(pedidos.every(q => JSON.stringify(q.paleta) === JSON.stringify(pedidos[0].paleta) && q.trazo === TRAZO_ANIMACION && q.zonas && q.zonas.texto.h > 200));
  assert.equal(pedidos[0].paleta!.fondo, "#0c0a1e"); assert.equal(pedidos.find(q => q.escena === 1)!.camara, "movimiento acercar", "la cámara del Director de cámara llega al animador (la actúa la animación)");
  const pr = promptUsuarioSimulacion(pedidos[1]);
  assert.match(pr, /SUJETO = contador de neuronas/); assert.match(pr, /ZONAS LIBRES/); assert.match(pr, /lineWidth = 8/); assert.match(pr, /"fondo":"#0c0a1e"/); assert.match(pr, /dato; no lo repitas\): 800000 · neuronas en el chip/);
  // caché: la misma acción no se vuelve a pedir
  const cache = new Map<string, ResultadoSimulacion>(), p2 = plan5(); let n = 0;
  await animarEscenas(p2, [acc("tejido vivo")], async () => { n++; return ok(); }, { cat, cache });
  await animarEscenas(plan5(), [acc("tejido vivo")], async () => { n++; return ok(); }, { cat, cache }); assert.equal(n, 1);
  assert.deepEqual(await mapaConTope([1, 2, 3, 4, 5, 6, 7], 3, async x => x * 2), [2, 4, 6, 8, 10, 12, 14]); assert.equal(ANIMADOR_CONCURRENCIA, 4);
});

test("cupo: el animador fijo (Opus) que responde 429 deja de llamarse en la corrida y las escenas siguen con los peldaños fuertes del bot", async () => {
  const llamadas: string[] = [], cupo = nuevoCupo();
  const bot: NivelDirector[] = [{ nombre: "gpt-2-luna", ia: async () => "{}" }, { nombre: "gpt-2-sol", ia: async () => { llamadas.push("sol"); return JSON.stringify({ codigo: EJEMPLO_PONG }); } }];
  const esc = asignarEscalera(bot, { conexion: "claude", modelo: "claude-opus-5-5" }, { funcion: "animacion", fabricar: () => async () => { llamadas.push("opus"); await new Promise(r => setTimeout(r, 10)); throw new Error("429 Too Many Requests"); }, cupo, aviso: () => {}, origen: "preset tripulacion-claude", modo: "lanzar" });
  const valida = async () => ({ ok: true, errores: [], medidas: { ms: [3], varianza: [], cambio: [], firmas: [], total: 0 } });
  const p = plan5(), acciones = [acc("tejido vivo"), acc("contador de neuronas"), acc("pulso eléctrico"), acc("línea de errores")];
  const r = await animarEscenas(p, acciones, q => escribirSimulacion(q, esc, valida), { cat, concurrencia: 2 });
  assert.deepEqual(r.animadas, [1, 2, 3, 4]);
  assert.equal(llamadas.filter(x => x === "opus").length, 2, `solo las 2 primeras (en vuelo a la vez) tocan a Opus: ${llamadas.join(",")}`);
  assert.ok(cupo.sinCupo.has("claude")); assert.equal(llamadas.filter(x => x === "sol").length, 4);
});

// ---------------------------------------------------------------- Director de tres roles con animador
const GUIONISTA = JSON.stringify({ titulo: "Minicerebros", datosDuros: [], musica: { genero: "lofi", energia: "media", descripcion: "calm" }, beats: g5.beats.map(b => ({ rol: b.rol, voz: b.voz, intencion: b.intencion })) });
const SONIDO = [{ escena: 1, capa: "AMB", fuente: "lab hum", material: "glass", accion: "steady low drone", espacio: "small lab", distancia: "far", intensidad: "soft", nivel_voz_db: -22, loop: true }, { escena: 3, capa: "SFX", fuente: "electric zap", material: "metal", accion: "short pulse", espacio: "small lab", distancia: "close", intensidad: "medium", nivel_voz_db: -14 }, { escena: 5, capa: "SFX", fuente: "soft ui button", material: "plastic", accion: "clicks once", espacio: "quiet room", distancia: "close", intensidad: "soft", nivel_voz_db: -14 }];
const CAMARA = JSON.stringify({ sonido: SONIDO, escenas: [
  { beat: 1, encuadre: "general", camara: "acercar", transicion: "zoom", corteAlGolpe: true }, { beat: 2, encuadre: "detalle", camara: "izquierda", transicion: "deslizar", corteAlGolpe: false },
  { beat: 3, encuadre: "medio", camara: "orbita", transicion: "fundido", corteAlGolpe: false }, { beat: 4, encuadre: "general", camara: "alejar", transicion: "zoom", corteAlGolpe: false },
  { beat: 5, encuadre: "medio", camara: "acercar", transicion: "corte", corteAlGolpe: true }] });
test("Director de tres roles con animador: el arte sin storyboard se rechaza con el motivo; con acciones, el plan sale con 2 escenas animadas, texto, un mundo y el cta", async () => {
  const prompts: string[] = []; let artes = 0;
  const ia = (nombre: string): NivelDirector => ({ nombre, ia: async (s, p) => {
    if (/GUIONISTA/.test(s)) return GUIONISTA;
    if (/DIRECTOR DE ARTE/.test(s)) { prompts.push(s + "\n" + p); artes++; return artes === 1 ? esc5([]) : escMix([undefined, acc("células sueltas"), acc("pulso eléctrico"), undefined]); }
    return CAMARA;
  } });
  const esc: EscalerasRoles = { guionista: [ia("luna")], arte: [ia("luna")], camara: [ia("luna")] }, pedidos: PedidoSimulacion[] = [];
  const r = await dirigirPorRoles({ tema: "Minicerebros que aprenden", datos: "organoides cerebrales", duracion: 15, aspecto: "9:16", imagenesLocales: false }, esc, { cat, hoy: new Date("2026-11-21T10:00:00Z"), historial: [], animar: { escribir: async q => { pedidos.push(q); return ok(); } } });
  assert.equal(r.segura, false, r.avisos.join("|"));
  assert.equal(artes, 2); assert.match(prompts[0], /STORYBOARD DE ACCIÓN/); assert.match(prompts[1], /Storyboard de acción: 0 de 5/);
  assert.deepEqual(r.guion.escenas.map(e => e.formato), ["gancho", "simulacion", "simulacion", "bloque", "cta"], "2 animadas + texto + mundo + cta: 3 recursos distintos, como pide la hoja");
  assert.equal(pedidos.length, 2); assert.ok(r.avisos.some(a => /Animador: 2 escena\(s\) animada\(s\)/.test(a)), r.avisos.join("|"));
});

// ---------------------------------------------------------------- regla «movimiento-real»
/** Miniatura sintética: un disco claro en (cx, cy) sobre una rejilla tenue (la «textura» que una cámara desliza). */
/** Promediada 4x4 por píxel, como la miniatura suavizada de la página (miniSuave). */
function mini(w: number, h: number, o: { cx: number; cy: number; r?: number; dx?: number; escala?: number }): Float32Array {
  const v = new Float32Array(w * h), s = o.escala ?? 1, dx = o.dx ?? 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const px = x + (sx + 0.5) / 4 - 0.5, py = y + (sy + 0.5) / 4 - 0.5;
      const X = (px - w / 2) / s + w / 2 - dx, Y = (py - h / 2) / s + h / 2;       // la cámara (traslación + escala) mueve TODO el cuadro
      const rej = (Math.floor(X / 6) + Math.floor(Y / 6)) % 2 ? 60 : 20, d = Math.hypot(X - o.cx, Y - o.cy);
      acc += d < (o.r ?? 9) ? 230 : rej;
    }
    v[y * w + x] = acc / 16;
  }
  return v;
}
test("movimiento-real (puro): una cámara que desliza o acerca TODO el cuadro no cuenta; un sujeto que se mueve sí", () => {
  const w = 64, h = 114, base = mini(w, h, { cx: 32, cy: 57 });
  const desliza = AN.residualAlineado(base, mini(w, h, { cx: 32, cy: 57, dx: 2 }), w, h), acerca = AN.residualAlineado(base, mini(w, h, { cx: 32, cy: 57, escala: 1.02 }), w, h);
  assert.ok(desliza.bruto > 0.1 && desliza.residual < 0.01, JSON.stringify(desliza)); assert.equal(desliza.dx, 2);
  assert.ok(acerca.residual < 0.02, JSON.stringify(acerca));
  const sujeto = AN.residualAlineado(base, mini(w, h, { cx: 44, cy: 70 }), w, h);
  assert.ok(sujeto.residual > 0.03, JSON.stringify(sujeto));
  const j = AN.juicioMovimiento([{ escena: 1, dur: 6, pares: 10, real: 1 }, { escena: 2, dur: 6, pares: 10, real: 0.2 }, { escena: 3, dur: 6, pares: 10, real: 0.9 }], 18);
  assert.deepEqual(j, { soloCamara: [2], pctTiempo: 33.3, ok: false }, "una sola escena pero más del 30 % del tiempo");
  assert.equal(AN.juicioMovimiento([{ escena: 1, dur: 6, pares: 10, real: 1 }, { escena: 2, dur: 3, pares: 10, real: 0.1 }, { escena: 3, dur: 6, pares: 10, real: 0.9 }], 15).ok, true, "el cta corto quieto pasa");
});
test("movimiento-real en la hoja: falla con 2 escenas que solo tienen cámara, la corrige el Director de arte y el detalle dice cuáles", () => {
  const g = plan5().guion as Guion, mv = (reales: number[]) => ({ escenas: reales.map((real, i) => ({ escena: i + 1, formato: g.escenas[i].formato, dur: 5, pares: 10, activos: real * 10, real, residual: 0, bruto: 0 })), ...AN.juicioMovimiento(reales.map((real, i) => ({ escena: i + 1, dur: 5, pares: 10, real })), 23), umbral: 0.02, paso: 0.4, dt: 0.2 });
  const pag = (reales: number[]) => ({ quieto: { pct: 5, pares: 36, intervalo: 0.2, cambioMedio: 0.1 }, escenas: [], movimiento: mv(reales) });
  const malo = armarMetricas(g, pag([0.9, 0.2, 0.3, 1, 0.1]), { cat }), regla = malo.reglas.find(r => r.id === "movimiento-real")!;
  assert.equal(regla.ok, false); assert.match(regla.detalle, /escena\(s\) 2 \(contador, 20 %\), 3 \(bloque, 30 %\), 5 \(cta, 10 %\) solo tienen movimiento de cámara/);
  assert.equal(rolDeFalla("movimiento-real"), "arte"); assert.equal(rolVideoDeFalla("movimiento-real"), "arte");
  assert.equal(armarMetricas(g, pag([0.9, 0.8, 1, 1, 0.1]), { cat }).reglas.find(r => r.id === "movimiento-real")!.ok, true);
  assert.equal(armarMetricas(g, { quieto: { pct: 5, pares: 36, intervalo: 0.2, cambioMedio: 0.1 }, escenas: [] }, { cat }).reglas.some(r => r.id === "movimiento-real"), false, "página vieja sin la medida: no se inventa la regla");
});

// ---------------------------------------------------------------- con el navegador del motor
test("caja: una animación que tapa la franja del texto se rechaza con el motivo; la que la deja libre pasa", async () => {
  const z = zonasDeAspecto("9:16", "generico"), zl = [{ ...z.texto, nombre: "del texto (arriba)" }, { ...z.subtitulos, nombre: "del subtítulo (abajo)" }];
  const tapa = `ctx.fillStyle = paleta.acento; ctx.fillRect(0, ${z.texto.y}, w, ${z.texto.h}); ctx.beginPath(); ctx.arc(w / 2 + Math.sin(t * 3) * 200, h / 2, 120, 0, 6.3); ctx.fill();`;
  const v = await abrirValidador();
  try {
    const a = await v.validar({ codigo: tapa, semilla: 7, len: 4, zonaLibre: zl }); assert.equal(a.ok, false); assert.match(a.errores.join(" "), /zona del texto \(arriba\).*ocupas el (9\d|100) %/);
    const b = await v.validar({ codigo: EJEMPLO_PARTICULAS, semilla: 7, len: 4, zonaLibre: [zl[0]] }); assert.equal(b.ok, true, b.errores.join("|")); assert.ok(b.medidas.zona![0] <= 0.3, String(b.medidas.zona));
    // un cuadrado que se arrastra lento: cambia entre los cuadros de prueba (no está «quieta») pero casi nada en 0,2 s → la hoja lo contaría como escena quieta
    const lento = await v.validar({ codigo: "ctx.fillStyle = paleta.acento; ctx.fillRect(200 + t * 20, 900, 120, 120);", semilla: 7, len: 6 });
    assert.equal(lento.ok, false); assert.match(lento.errores.join(" "), /Se mueve muy poco: en 5 de 5 instantes/); assert.equal(lento.medidas.movimiento, 0);
    assert.ok(b.medidas.movimiento! >= 0.5, String(b.medidas.movCambio));
  } finally { await v.cerrar(); }
});
test("página: la capa de texto cae en su franja, la escena animada tiene movimiento real y la tarjeta con cámara no", async () => {
  const z = zonasDeAspecto("9:16", "generico");
  const guion = validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [
    { formato: "simulacion", dur: 5, planos: false, datos: { idea: "Células sueltas que se reconocen y se agrupan", codigo: EJEMPLO_PARTICULAS, capa: "titular", rotulo: "Se buscan y se *agrupan*" } },
    { formato: "simulacion", dur: 4, planos: false, datos: { idea: "Pong que aprende", codigo: EJEMPLO_PONG, capa: "dato", valor: "800.000", rotulo: "neuronas" } },
    { formato: "bloque", dur: 5, camara: "acercar", datos: { texto: "Una tarjeta que solo se *acerca*" } },
    { formato: "cta", dur: 3, datos: { texto: "Mira la noticia", accion: "Ver" } }] }, cat);
  assert.equal(guion.ok, true, guion.errores.join("|"));
  const [r] = (await probeGuiones([{ guion: guion.guion!, times: [2.5, 7.5], info: true, width: 540, analisis: { muestras: 12 } }])).results;
  assert.equal(r.ok, true, r.error);
  const dentro = (x: { x: number; y: number; w: number; h: number }) => x.y >= z.texto.y - 12 && x.y + x.h <= z.texto.y + z.texto.h + 12;
  const t1 = r.frames[0].rects.filter(x => /AGRUPAN|BUSCAN/i.test(x.t)), t2 = r.frames[1].rects.filter(x => /800/.test(x.t));
  assert.ok(t1.length >= 2 && t1.every(dentro), `titular en la franja: ${JSON.stringify(t1)}`); assert.ok(t2.length >= 1 && t2.every(dentro), `dato en la franja: ${JSON.stringify(r.frames[1].rects)}`);
  assert.equal(r.frames[1].info?.capa, "dato");
  const mv = r.analisis!.movimiento!;
  assert.ok(mv.escenas[0].real >= 0.5 && mv.escenas[1].real >= 0.5, JSON.stringify(mv.escenas)); assert.ok(mv.escenas[2].real < 0.5, `la tarjeta que se acerca no tiene movimiento real: ${JSON.stringify(mv.escenas[2])}`);
});
test("Director de arte que nunca entrega el storyboard: se le pide una vez sin él y el video sale con tarjetas (no se pierde el plan ni se llama al animador)", async () => {
  let artes = 0; const pedidos: PedidoSimulacion[] = [];
  const ia = (nombre: string): NivelDirector => ({ nombre, ia: async s => (/GUIONISTA/.test(s) ? GUIONISTA : /DIRECTOR DE ARTE/.test(s) ? (artes++, esc5([])) : CAMARA) });
  const esc: EscalerasRoles = { guionista: [ia("luna")], arte: [ia("luna")], camara: [ia("luna")] };
  const r = await dirigirPorRoles({ tema: "Minicerebros que aprenden", datos: "organoides cerebrales", duracion: 15, aspecto: "9:16", imagenesLocales: false }, esc, { cat, hoy: new Date("2026-11-21T10:00:00Z"), historial: [], reintentos: 1, animar: { escribir: async q => { pedidos.push(q); return ok(); } } });
  assert.equal(r.segura, false, r.avisos.join("|")); assert.equal(artes, 3, "2 con storyboard (plan + 1 reintento) y 1 sin él");
  assert.ok(r.avisos.some(a => /no entregó el storyboard de acción/.test(a))); assert.equal(pedidos.length, 0);
  assert.deepEqual(r.guion.escenas.map(e => e.formato), ["gancho", "lamina", "terminal", "bloque", "cta"]);
});
test("hoja → animador: una escena ANIMADA que la hoja mide quieta (movimiento-real) se reescribe con el motivo medido y su código anterior; las demás salen de la caché", async () => {
  const ia = (nombre: string): NivelDirector => ({ nombre, ia: async s => (/GUIONISTA/.test(s) ? GUIONISTA : /DIRECTOR DE ARTE/.test(s) ? escMix([undefined, acc("células sueltas"), acc("pulso eléctrico"), undefined]) : CAMARA) });
  const esc: EscalerasRoles = { guionista: [ia("luna")], arte: [ia("luna")], camara: [ia("luna")] }, pedidos: PedidoSimulacion[] = [];
  let mediciones = 0;
  const medir = async (g: Guion) => {
    mediciones++;
    const reales = mediciones === 1 ? [0.9, 0.1, 0.2, 0.9, 0.1] : [0.9, 0.8, 0.7, 0.9, 0.1];
    return armarMetricas(g, { quieto: { pct: 5, pares: 36, intervalo: 0.2, cambioMedio: 0.1 }, escenas: [], movimiento: { escenas: reales.map((real, i) => ({ escena: i + 1, formato: g.escenas[i].formato, dur: 5, pares: 10, activos: real * 10, real, residual: 0, bruto: 0 })), ...AN.juicioMovimiento(reales.map((real, i) => ({ escena: i + 1, dur: 5, pares: 10, real })), 23), umbral: 0.02, paso: 0.4, dt: 0.2 } }, { cat });
  };
  const r = await dirigirPorRoles({ tema: "Minicerebros que aprenden", datos: "organoides cerebrales", duracion: 15, aspecto: "9:16", imagenesLocales: false }, esc, { cat, hoy: new Date("2026-11-21T10:00:00Z"), historial: [], medir, animar: { escribir: async q => { pedidos.push(q); return ok(q.corregir ? EJEMPLO_PONG : EJEMPLO_PARTICULAS); } } });
  assert.equal(mediciones, 2); assert.equal(r.revisiones, 1, r.avisos.join("|"));
  const re = pedidos.filter(q => q.corregir);
  assert.deepEqual(re.map(q => q.escena).sort(), [2, 3], "solo las dos escenas animadas que la hoja midió quietas");
  assert.match(re[0].corregir![0], /movimiento|se mueve de verdad solo el (10|20) %/); assert.equal(re[0].previo, EJEMPLO_PARTICULAS, "con su código anterior");
  assert.equal(pedidos.length, 4, "2 la primera vez + 2 reescritas");
  assert.equal(r.guion.escenas[1].datos.codigo, EJEMPLO_PONG); assert.equal(r.guion.escenas[2].datos.codigo, EJEMPLO_PONG); assert.equal(r.guion.escenas[0].formato, "gancho", "la escena de texto no se anima");
  assert.equal(r.aprobado, true, r.metricas);
});

// ---------------------------------------------------------------- animarEscena (API reutilizable) y el OJO del animador
const hojaFalsa = (movs: number[], texto = 0.05): HojaOjo => ({ png: "data:image/png;base64,iVBORw0KGgo=", ancho: 10, alto: 10, medidas: movs.map((mov, i) => ({ t: i + 0.3, mov, zonas: [texto, 0] })) });
test("animarEscena: el spec de un director (sujetos, acción, interacción, cámara, luz, caja del texto) llega al prompt del animador", () => {
  const caja = { x: 80, y: 300, w: 900, h: 280 };
  const p = pedidoDeSpec({ escena: 2, sujetos: ["un robot", "una gata"], accion: "el robot le lanza una pelota a la gata", momento_clave: "la gata la atrapa en el aire", interaccion: "juegan a atrapar", estilo: "3d", camara: "plano medio que sigue la pelota", luz: "contraluz cálido", cajaTexto: caja, paleta: { fondo: "#111111", acento: "#ffcc00" } });
  assert.equal(p.estilo, "3d"); assert.deepEqual(p.zonas!.texto, caja); assert.equal(p.accion!.sujeto, "un robot, una gata");
  const pr = promptUsuarioSimulacion(p);
  for (const re of [/SUJETO = un robot, una gata/, /INTERACCIÓN \(cómo se relacionan los sujetos\): juegan a atrapar/, /cámara plano medio que sigue la pelota · luz contraluz cálido/, /texto de la escena x 80–980, y 300–580/, /"acento":"#ffcc00"/]) assert.match(pr, re);
  const m = medidaDeHoja(hojaFalsa([0.05, 0.001, 0.03, null as unknown as number, 0.04], 0.12));
  assert.deepEqual([m.movimiento, m.zonaTexto], [0.75, 0.12]); assert.match(descripcionMedida(m), /en 75 % de los cuadros[\s\S]*t=1.3 s: cambia 0.1 %/);
});
test("ojo (descripción medida): tras la caja el MISMO modelo ve lo medido de su escena, corrige y aprueba; se mide antes y después (máx. 2 vueltas)", async () => {
  const llamadas: string[] = [], hojas: Array<string> = [];
  const resp = [JSON.stringify({ codigo: EJEMPLO_PARTICULAS }), JSON.stringify({ vi: "el punto es chico y casi no se mueve", cambios: "más partículas y más grandes", codigo: EJEMPLO_PONG }), JSON.stringify({ vi: "se ve el juego completo", ok: true })];
  const modelo: NivelDirector[] = [{ nombre: "claude-opus-5-5", fijo: true, ia: async (s, p) => { llamadas.push(/OJO DE TU PROPIA ESCENA/.test(s) ? `ojo:${/LO MEDIDO/.test(p) ? "medida" : "?"}` : "escribe"); return resp.shift()!; } }];
  const validador = { validar: async () => ({ ok: true, errores: [], medidas: { ms: [3], varianza: [], cambio: [], firmas: [], total: 0 } }), hoja: async (s: SpecSimulacion) => { hojas.push(s.codigo === EJEMPLO_PONG ? "pong" : "part"); return s.codigo === EJEMPLO_PONG ? hojaFalsa([0.05, 0.06, 0.04, 0.05]) : hojaFalsa([0.001, 0.03, 0.002, 0.001]); } };
  const r = await animarEscena({ escena: 1, sujetos: "una red de neuronas", accion: "se enciende de a poco", momento_clave: "late entera" }, { modelo, validador, ojo: {} });
  assert.equal(r.ok, true); assert.equal(r.codigo, EJEMPLO_PONG, "quedó la corrección del ojo");
  assert.deepEqual(llamadas, ["escribe", "ojo:medida", "ojo:medida"]); assert.equal(r.llamadas, 3);
  assert.equal(r.ojo!.modo, "medida"); assert.equal(r.ojo!.vueltas, 2); assert.equal(r.ojo!.corrigio, true);
  assert.deepEqual([r.ojo!.antes.movimiento, r.ojo!.despues.movimiento], [0.25, 1], "medido antes y después");
  assert.deepEqual(hojas, ["part", "pong"]); assert.ok(r.ojo!.hojas.every(h => fs.existsSync(h)), "las hojas quedan en disco (PNG)");
  // una corrección que empeora lo medido no se acepta
  const peor = [JSON.stringify({ codigo: EJEMPLO_PONG }), JSON.stringify({ cambios: "x", codigo: EJEMPLO_PARTICULAS })];
  const r2 = await animarEscena({ sujetos: "algo grande", accion: "se mueve todo el rato" }, { modelo: [{ nombre: "m", fijo: true, ia: async () => peor.shift()! }], validador, ojo: { vueltas: 1 } });
  assert.equal(r2.codigo, EJEMPLO_PONG); assert.match(r2.ojo!.notas.join(" "), /empeora lo medido/);
  // sin ojo: igual que antes (una llamada)
  const r3 = await animarEscena({ sujetos: "algo grande", accion: "se mueve todo el rato" }, { modelo: [{ nombre: "m", fijo: true, ia: async () => JSON.stringify({ codigo: EJEMPLO_PONG }) }], validador, ojo: false });
  assert.equal(r3.ojo, undefined); assert.equal(r3.llamadas, 1);
});
test("ojo (imagen): el modelo recibe la RUTA de la hoja PNG; si dice que no puede verla, sigue con la descripción medida", async () => {
  const rutas: string[] = [], validador = { validar: async () => ({ ok: true, errores: [], medidas: { ms: [3], varianza: [], cambio: [], firmas: [], total: 0 } }), hoja: async () => hojaFalsa([0.05, 0.05, 0.05, 0.05]) };
  let porTexto = 0;
  const modelo: NivelDirector[] = [{ nombre: "m", fijo: true, ia: async (s) => { if (/OJO DE TU PROPIA ESCENA/.test(s)) { porTexto++; return JSON.stringify({ vi: "todo bien", ok: true }); } return JSON.stringify({ codigo: EJEMPLO_PONG }); } }];
  const r = await animarEscena({ sujetos: "pelota", accion: "rebota sin parar" }, { modelo, validador, ojo: { ver: async (_s, p, ruta) => { rutas.push(ruta); assert.match(p, /mira la imagen .*ojo-escena-0-v0\.png/); return "No puedo ver la imagen en esta sesión."; } } });
  assert.equal(rutas.length, 1); assert.ok(fs.existsSync(rutas[0])); assert.equal(porTexto, 1); assert.equal(r.ojo!.modo, "medida"); assert.match(r.ojo!.notas.join(" "), /no pudo leer la imagen/);
});
test("caja: la hoja del ojo trae 5 cuadros reales (PNG) con lo medido en cada uno", async () => {
  const v = await abrirValidador();
  try {
    const z = zonasDeAspecto("9:16", "generico"), h = await v.hoja({ codigo: EJEMPLO_PARTICULAS, semilla: 7, len: 5, zonaLibre: [z.texto, z.subtitulos] });
    assert.match(h.png, /^data:image\/png;base64,/); assert.ok(h.png.length > 20000); assert.equal(h.medidas.length, 5); assert.ok(h.ancho > 1000);
    const m = medidaDeHoja(h); assert.ok(m.movimiento >= 0.5, JSON.stringify(m)); assert.ok(m.zonaTexto <= 0.3);
  } finally { await v.cerrar(); }
});
test("variedad-recursos (regla medida, aviso) y huella por recurso de escena: cinco tarjetas distintas siguen siendo «texto»", () => {
  const g = plan5().guion as Guion, m = armarMetricas(g, { quieto: { pct: 5, pares: 36, intervalo: 0.2, cambioMedio: 0.1 }, escenas: [] }, { cat }), v = m.reglas.find(r => r.id === "variedad-recursos")!;
  assert.equal(v.ok, false); assert.equal(v.aviso, true, "blanda: se informa, no frena"); assert.deepEqual(m.recursos, { lista: ["texto", "texto", "texto", "texto", "cta"], distintos: 1, texto: 4 });
  assert.equal(rolDeFalla("variedad-recursos"), "arte");
  const mix = { ...g, historia: { personajes: [], escenarios: [] }, escenas: [{ formato: "historia", datos: {} }, { formato: "capa3d", datos: { estilo: "papel" } }, { formato: "simulacion", datos: {} }, { formato: "lamina", datos: {}, mundo: { tipo: "pelea" } }, { formato: "cta", datos: {} }] };
  assert.deepEqual(huellaDe(mix as never, "2026-11-21").recursosEscena, ["personajes", "3d-papel", "simulacion", "mundo", "cta"]);
});

// ---- 2026-11-22: el plan de arte anticipa «variedad-recursos» (antes: 4 escenas de texto con acción → 4 «simulacion» → 1 recurso y la hoja devolvía el plan)
test("Director de arte con animador: exige variedad de recursos TRAS animar (la hoja los cuenta como 1 «simulacion»); un plan que reparte 3D e imagen pasa", () => {
  const cuatro = [acc("tejido vivo"), acc("células sueltas"), acc("pulso eléctrico"), acc("línea de errores")];
  const todoTexto = validarArte(esc5(cuatro), { cat, guionista: g5, imagenesLocales: false, storyboard: true });
  assert.equal(todoTexto.ok, false, "cuatro animaciones de texto = un solo recurso");
  assert.match(todoTexto.errores.join(" "), /Variedad de recursos: tras animar.*simulacion → simulacion → simulacion → simulacion → cta.*1 recurso\(s\) distinto/);
  assert.deepEqual(recursosTrasAnimar([{ formato: "gancho", accion: {} }, { formato: "capa3d", datos: { estilo: "anime" }, accion: {} }, { formato: "imagen-fondo" }, { formato: "cta" }]), ["simulacion", "3d-anime", "clip", "cta"]);
  const ok3 = validarArte(escMix([undefined, acc("células sueltas"), acc("pulso eléctrico"), undefined]), { cat, guionista: g5, imagenesLocales: false, storyboard: true });
  assert.equal(ok3.ok, true, "texto + 2 animadas + mundo + cta: 3 recursos y todos se mueven: " + ok3.errores.join("|"));
  const con3d = JSON.parse(esc5(cuatro)); con3d.escenas[1] = { beat: 2, recurso: "modelo3d", formato: "capa3d", datos: { estilo: "anime" }, accion: acc("células sueltas") };
  const v = validarArte(JSON.stringify(con3d), { cat, guionista: g5, imagenesLocales: false, storyboard: true });
  assert.match(v.errores.join(" "), /Movimiento real: la escena 2 \(3D\)/, "un 3D (36 % medido) deja una escena quieta además del cta: la hoja falla movimiento-real");
  assert.equal(validarArte(esc5([]), { cat, guionista: g5, imagenesLocales: false }).ok, true, "sin animador no se exige (como antes)");
});

// ---- 2026-11-22: toda «imagen-fondo» y el cta salen con movimiento PROPIO (no solo cámara): corrida real con 4 escenas sobre el umbral (imagen 6-15 %, cta 0 %) y movimiento-real fallaba.
// Primera versión (Claire): barras de luz decorativas en la franja sin texto. Ahora el movimiento viene del SUJETO y las capas (parallax 2.5D) y de las piezas del cta; el fondo queda estático si falta la imagen.
/** Una «foto» sintética de 270x480: fondo azul oscuro (con una ventana clara, o plano) y una «persona» naranja (cabeza, torso, brazos y piernas: tiene contorno, como un sujeto de verdad); y el MISMO cuadro recortado (PNG con alfa), como lo deja rembg. */
function fotoSintetica(o: { plano?: boolean } = {}): { dir: string; imagen: string; sujeto: string; mascara: Uint8Array; ancho: number; alto: number } {
  const ancho = 270, alto = 480, dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-capas-")), foto = Buffer.alloc(ancho * alto * 4), rec = Buffer.alloc(ancho * alto * 4), mascara = new Uint8Array(ancho * alto);
  const persona = (x: number, y: number) => {
    const u = x / ancho, v = y / alto, cab = (u - 0.45) ** 2 / 0.07 ** 2 + (v - 0.34) ** 2 / 0.05 ** 2 <= 1, tor = (u - 0.45) ** 2 / 0.12 ** 2 + (v - 0.5) ** 2 / 0.14 ** 2 <= 1;
    const bra = v > 0.4 && v < 0.64 && (Math.abs(u - 0.29) < 0.03 || Math.abs(u - 0.61) < 0.03), pie = v > 0.6 && v < 0.84 && (Math.abs(u - 0.4) < 0.045 || Math.abs(u - 0.5) < 0.045);
    return cab || tor || bra || pie;
  };
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const o4 = (y * ancho + x) * 4, ven = !o.plano && x > ancho * 0.7 && y < alto * 0.3, dentro = persona(x, y);
    const bg = ven ? [200, 215, 235] : [14, 22, 52], su = [235, 120 + 60 * (y / alto), 40];
    const c = dentro ? su : bg; foto[o4] = c[0]; foto[o4 + 1] = c[1]; foto[o4 + 2] = c[2]; foto[o4 + 3] = 255;
    if (dentro) { rec[o4] = su[0]; rec[o4 + 1] = su[1]; rec[o4 + 2] = su[2]; rec[o4 + 3] = 255; mascara[y * ancho + x] = 1; }
  }
  const imagen = path.join(dir, "foto.png"), sujeto = path.join(dir, "foto-sujeto.png");
  fs.writeFileSync(imagen, escribirPng({ ancho, alto, datos: foto })); fs.writeFileSync(sujeto, escribirPng({ ancho, alto, datos: rec }));
  return { dir, imagen, sujeto, mascara, ancho, alto };
}
const guionMovimiento = (datosImg: Record<string, unknown>) => validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [
  { formato: "imagen-fondo", dur: 4, camara: "acercar", datos: { texto: "Europa apuesta *500 millones*", ...datosImg } },
  { formato: "imagen-fondo", dur: 4, camara: "izquierda", datos: { texto: "Un robot sin cabeza", velo: "completo", ...datosImg } },
  { formato: "bloque", dur: 4, camara: "acercar", datos: { texto: "Una tarjeta que solo se *acerca*" } },
  { formato: "cta", dur: 4, datos: { texto: "Mira la noticia", accion: "Ver" } }] }, cat);

test("movimiento-real en la página: imagen-fondo (sujeto + fondo en capas) y cta se mueven solos (≥ 50 % de los pares activos descontada la cámara); sin LLM, medido con la hoja", async () => {
  const f = fotoSintetica();
  try {
    const guion = guionMovimiento({ imagen: f.imagen, sujeto: f.sujeto });
    assert.equal(guion.ok, true, guion.errores.join("|"));
    const [r] = (await probeGuiones([{ guion: guion.guion!, times: [], width: 540, analisis: { muestras: 12 } }])).results;
    assert.equal(r.ok, true, r.error);
    const mv = r.analisis!.movimiento!, real = mv.escenas.map(e => e.real);
    assert.ok(real[0] >= 0.5 && real[1] >= 0.5, `imagen-fondo con movimiento propio: ${JSON.stringify(mv.escenas)}`);
    assert.ok(real[3] >= 0.5, `el cta se mueve de forma continua: ${JSON.stringify(mv.escenas[3])}`);
    assert.ok(real[2] < 0.5, `control: la tarjeta que solo se acerca sigue sin movimiento real (la medición no se volvió ciega): ${JSON.stringify(mv.escenas[2])}`);
    const m = armarMetricas(guion.guion!, r.analisis!, { cat });
    assert.ok(m.reglas.find(x => x.id === "movimiento-real")!.ok, m.reglas.find(x => x.id === "movimiento-real")!.detalle);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

/** Fracción de píxeles de la región cuya luminancia cambia más de 30 entre dos cuadros (misma vara que la regla: |ΔY| > 30). */
function cambioEnRegion(a: ImagenRGBA, b: ImagenRGBA, region: (x: number, y: number) => boolean): number {
  let n = 0, c = 0;
  for (let y = 0; y < a.alto; y++) for (let x = 0; x < a.ancho; x++) {
    if (!region(x, y)) continue; n++;
    const o = (y * a.ancho + x) * 4, la = 0.2126 * a.datos[o] + 0.7152 * a.datos[o + 1] + 0.0722 * a.datos[o + 2], lb = 0.2126 * b.datos[o] + 0.7152 * b.datos[o + 1] + 0.0722 * b.datos[o + 2];
    if (Math.abs(la - lb) > 30) c++;
  }
  return n ? c / n : 0;
}
/** Cuadros (PNG de 270x480) de un guion en los instantes pedidos. */
async function cuadros(guion: Guion, tiempos: number[], dir: string): Promise<ImagenRGBA[]> {
  const items = tiempos.map(t => ({ guion, times: [t], width: 270, height: 480, thumb: { width: 270, height: 480, type: "image/png" as const, dir, base: `c${Math.round(t * 100)}` } }));
  const { results } = await probeGuiones(items);
  return results.map((r, i) => { assert.equal(r.ok, true, r.error); return leerPng(fs.readFileSync(r.frames[0].thumb!)); });
}

test("imagen-fondo: el movimiento sale del SUJETO (sobre un fondo plano el cambio cae casi todo en su silueta), no de una capa decorativa", async () => {
  const f = fotoSintetica({ plano: true });
  try {
    const g1 = validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [{ formato: "imagen-fondo", dur: 4, datos: { texto: "Un robot", imagen: f.imagen, sujeto: f.sujeto } }] }, cat);
    assert.equal(g1.ok, true, g1.errores.join("|"));
    // región «del sujeto»: su silueta dilatada 44 px (él, su luz de contorno, su sombra y su vaivén); el texto abajo queda fuera de la prueba (bajo 0,62 del alto)
    const dil = 44, alto62 = f.alto * 0.62, en = (x: number, y: number) => { if (y > alto62) return false; for (let dy = -dil; dy <= dil; dy += 4) for (let dx = -dil; dx <= dil; dx += 4) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < f.ancho && yy < f.alto && f.mascara[yy * f.ancho + xx]) return true; } return false; };
    const fuera = (x: number, y: number) => y <= alto62 && !en(x, y), area = (r: (x: number, y: number) => boolean) => { let n = 0; for (let y = 0; y < f.alto; y++) for (let x = 0; x < f.ancho; x++) if (r(x, y)) n++; return n; };
    const T = [1.6, 1.8, 2.2, 2.4, 2.8, 3.0], fr = await cuadros(g1.guion!, T, f.dir), aD = area(en), aF = area(fuera);
    let cDentro = 0, cFuera = 0, activos = 0;
    for (let i = 0; i < T.length; i += 2) { const d = cambioEnRegion(fr[i], fr[i + 1], en), o = cambioEnRegion(fr[i], fr[i + 1], fuera); cDentro += d * aD; cFuera += o * aF; if (d >= 0.01) activos++; }
    assert.ok(activos >= 2, `el sujeto se mueve en la mayoría de los pares (${activos}/3)`);
    assert.ok(cDentro > 0 && cFuera <= cDentro * 0.15, `el cambio está EN el sujeto: ${Math.round(cDentro)} px dentro de su silueta vs ${Math.round(cFuera)} px fuera (una capa decorativa en otra zona lo invertiría)`);
    // Control: sin imagen, el fondo queda estático después de la entrada.
    const g0 = validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [{ formato: "imagen-fondo", dur: 4, datos: { texto: "Un robot" } }] }, cat);
    const fr0 = await cuadros(g0.guion!, T, f.dir); let b0 = 0, b1 = 0; for (let i = 0; i < T.length; i += 2) { b0 += cambioEnRegion(fr0[i], fr0[i + 1], en) * aD; b1 += cambioEnRegion(fr0[i], fr0[i + 1], fuera) * aF; }
    assert.equal(b0 + b1, 0, "sin imagen no aparece movimiento decorativo en el fondo");
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test("imagen-fondo sin recorte: la imagen se anima en capas (máscara suave) y se mueve; sin imagen el fondo queda estático; el motor avisa en ambos casos", async () => {
  const f = fotoSintetica();
  try {
    const capas = guionMovimiento({ imagen: f.imagen }), [r] = (await probeGuiones([{ guion: capas.guion!, times: [], width: 540, analisis: { muestras: 12 } }])).results;
    assert.equal(r.ok, true, r.error);
    const real = r.analisis!.movimiento!.escenas.map(e => e.real);
    assert.ok(real[0] >= 0.5, `solo imagen (capas): se mueve: ${JSON.stringify(r.analisis!.movimiento!.escenas[0])}`);
    // el motor: segmentador que funciona / que falla / que devuelve «todo es sujeto» / sin imagen
    const guion = (datos: Record<string, unknown>) => validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [{ formato: "imagen-fondo", dur: 4, datos: { texto: "Hola", ...datos } }, { formato: "cta", dur: 3, datos: { accion: "Ver" } }] }, cat).guion!;
    const g = fotoSintetica(); fs.rmSync(g.sujeto);
    const bien = guion({ imagen: g.imagen }), logs: string[] = [];
    const ok = await prepararSujetos(bien, { segmentar: async (o, d) => { fs.writeFileSync(d, fs.readFileSync(f.sujeto)); return { archivo: d }; }, onLog: l => logs.push(l) });
    assert.deepEqual(ok.modos, [{ escena: 1, modo: "sujeto" }]); assert.equal(ok.segmentadas, 1); assert.deepEqual(ok.avisos, []); assert.equal(bien.escenas[0].datos.sujeto, g.imagen.replace(/\.png$/, "-sujeto.png"));
    assert.ok(fs.existsSync(path.join(g.dir, "foto-sujeto.png")) && logs.length >= 1);
    const otra = guion({ imagen: g.imagen }), cache = await prepararSujetos(otra, { segmentar: async () => { throw new Error("no debía llamarse: el recorte ya estaba hecho"); } });
    assert.equal(cache.reutilizadas, 1, "el recorte se reutiliza mientras la imagen no cambie"); assert.deepEqual(cache.modos, [{ escena: 1, modo: "sujeto" }]);
    fs.rmSync(path.join(g.dir, "foto-sujeto.png"));
    const falla = await prepararSujetos(guion({ imagen: g.imagen }), { segmentar: async () => { throw new Error("el modelo no cargó"); } });
    assert.deepEqual(falla.modos, [{ escena: 1, modo: "capas" }]); assert.match(falla.avisos.join(" "), /escena 1.*no pude recortar el sujeto \(el modelo no cargó\).*capas/);
    const todo = await prepararSujetos(guion({ imagen: g.imagen }), { segmentar: async (o, d) => { fs.writeFileSync(d, fs.readFileSync(g.imagen)); return { archivo: d }; } });
    assert.deepEqual(todo.modos, [{ escena: 1, modo: "capas" }]); assert.match(todo.avisos.join(" "), /el recorte no sirvió.*todo el cuadro quedó como sujeto/); assert.equal(fs.existsSync(path.join(g.dir, "foto-sujeto.png")), false, "un recorte inservible no queda en disco");
    const sin = await prepararSujetos(guion({}), { segmentar: async () => { throw new Error("sin imagen no se llama"); } });
    assert.deepEqual(sin.modos, [{ escena: 1, modo: "estatica" }]); assert.match(sin.avisos.join(" "), /escena 1.*no tiene imagen.*fondo permanece estático/);
    assert.equal(medirSujeto(fs.readFileSync(f.sujeto)).ok, true); assert.equal(modoImagenFondo({ imagen: "a.png", sujeto: "b.png" }), "sujeto"); assert.equal(modoImagenFondo({ imagen: "a.png" }), "capas"); assert.equal(modoImagenFondo({}), "estatica");
    fs.rmSync(g.dir, { recursive: true, force: true });
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test("contrato del guion: «sujeto» es un campo de imagen de imagen-fondo (PNG con alfa), no es fondo (no se desenfoca ni da la paleta) y el catálogo lo declara", () => {
  const campo = cat.formatos["imagen-fondo"].campos.find(c => c.clave === "sujeto");
  assert.ok(campo && campo.tipo === "imagen" && !campo.requerido, "campo opcional de tipo imagen");
  const g = validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [{ formato: "imagen-fondo", dur: 4, datos: { texto: "Hola", imagen: "~/a.png", sujeto: "~/a-sujeto.png" } }, { formato: "cta", dur: 3, datos: { accion: "Ver" } }] }, cat);
  assert.equal(g.ok, true, g.errores.join("|"));
  assert.deepEqual(imagenesDe(g.guion!, cat).sort(), ["~/a-sujeto.png", "~/a.png"], "las dos se cargan en la página");
  assert.deepEqual(imagenesFondo(g.guion!, cat), ["~/a.png"], "solo la foto recibe la luz de la dirección; el recorte es una capa propia");
  const mal = validarGuion({ version: 1, aspecto: "9:16", estilo: "neon", subtitulos: { modo: "off" }, escenas: [{ formato: "imagen-fondo", dur: 4, datos: { texto: "Hola", imagen: "~/a.png", sujeto: "~/a-sujeto.gif" } }] }, cat);
  assert.equal(mal.ok, false); assert.match(mal.errores.join(" "), /sujeto.*imagen/);
});

test("cta: el movimiento sale de SUS piezas (mensaje, botón, flecha, ondas) dentro de la caja del contenido; un bloque de texto que ya entró casi no cambia ahí", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-cta-"));
  try {
    const cta = validarGuion({ version: 1, aspecto: "9:16", estilo: "suizo", subtitulos: { modo: "off" }, escenas: [{ formato: "cta", dur: 4, datos: { texto: "Mira la noticia", accion: "Ver más", donde: "pradera.cl" } }] }, cat);
    assert.equal(cta.ok, true, cta.errores.join("|"));
    const T = [2.0, 2.2, 2.6, 2.8, 3.2, 3.4], fr = await cuadros(cta.guion!, T, dir);
    const { results } = await probeGuiones([{ guion: cta.guion!, times: [3.0] }]);
    const rects = results[0].frames[0].rects.filter(r => r.t && !r.c), x0 = Math.min(...rects.map(r => r.x)) / 4, x1 = Math.max(...rects.map(r => r.x + r.w)) / 4, y0 = Math.min(...rects.map(r => r.y)) / 4, y1 = Math.max(...rects.map(r => r.y + r.h)) / 4;
    const caja = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const c: number[] = []; for (let i = 0; i < T.length; i += 2) c.push(cambioEnRegion(fr[i], fr[i + 1], caja));
    assert.ok(c.filter(v => v >= 0.01).length >= 2, `la caja del contenido (${Math.round(x0)},${Math.round(y0)}-${Math.round(x1)},${Math.round(y1)}) cambia entre cuadros: ${c.map(v => v.toFixed(3))}`);
    // control: un bloque de texto con la misma caja no cambia (el texto ya entró)
    const bloque = validarGuion({ version: 1, aspecto: "9:16", estilo: "suizo", subtitulos: { modo: "off" }, escenas: [{ formato: "bloque", dur: 4, datos: { texto: "Mira la noticia" } }] }, cat), fb = await cuadros(bloque.guion!, T, dir);
    const b: number[] = []; for (let i = 0; i < T.length; i += 2) b.push(cambioEnRegion(fb[i], fb[i + 1], caja));
    assert.ok(b.filter(v => v >= 0.01).length <= 1, `control: un texto que ya entró casi no cambia en esa caja (a lo más un destello): ${b.map(v => v.toFixed(3))}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
