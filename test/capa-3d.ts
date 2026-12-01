/**
 * Capa 3D (2026-11-21): matemática del rig de cámara y definición de estilos. Sin navegador, sin GPU, sin red: entrada → salida.
 *  1. rig: ≥15 movimientos, cada uno con su pose exacta en t=0, medio y fin; determinismo por semilla; easings; mapa de los 9 movimientos 2D.
 *  2. estilos: valores por defecto y topes, impact frame (qué cuadros, en qué modo), sfx → impactos, líneas de velocidad, contorno de papel, planos 2.5D.
 *  3. API de enganche de src/runner/capa3d.ts: validación, duración, HTML autosuficiente, mapa 2D → 3D.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as path from "node:path";
import * as C from "../media/video/pradera-camara3d.js";
import * as E from "../media/video/pradera-estilos3d.js";
import { validarCapa3d, duracionCapa3d, htmlCapa3d, camara3dDe2d, impactosDeSfx, escenaCapa3d, CAPA3D_LIBS, ESTILOS_3D, MOVIMIENTOS_3D, FORMATO_CAPA3D, type Capa3dSpec } from "../src/runner/capa3d";
import { catalogo, validarGuion, compilarGuion, modelos3dDe, usaCapa3d, docGuionVideo, CAMARAS_3D } from "../src/runner/guion";
import { VIDEO_LIBS, VIDEO_SCENES, probeGuiones } from "../src/runner/video";
import { hojaDeContacto } from "../src/runner/hoja";

const raiz = process.cwd();
const cerca = (a: number, b: number, tol = 1e-6, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} esperaba ${b}, llegó ${a}`);
const vcerca = (a: number[], b: number[], tol = 1e-6, msg = "") => a.forEach((x, i) => cerca(x, b[i], tol, `${msg}[${i}]`));
const cam = (movimiento: string, extra: Record<string, unknown> = {}) => C.crear({ movimiento, duracion: 2, ...extra });
const pose = (movimiento: string, t: number, extra: Record<string, unknown> = {}) => cam(movimiento, extra).en(t);

test("hay al menos 15 movimientos distintos y todos dan poses finitas en t=0, medio y fin", () => {
  const ids = C.LISTA.map(m => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const quiero of ["dolly-in", "dolly-out", "truck-der", "truck-izq", "pedestal-arriba", "pedestal-abajo", "paneo", "tilt", "orbita", "arco", "grua", "dolly-zoom", "seguimiento", "rack-focus", "mano-alzada", "empuje-a-punto", "revelado-lateral", "push-in-overshoot"]) assert.ok(ids.includes(quiero), `falta ${quiero}`);
  assert.ok(ids.filter(i => i !== "fija").length >= 15);
  for (const id of ids) for (const t of [0, 1, 2]) {
    const p = pose(id, t);
    for (const v of [...p.pos, ...p.target, p.fov, p.roll, p.foco, p.apertura]) assert.ok(Number.isFinite(v), `${id} t=${t} devolvió ${v}`);
    assert.ok(p.fov > 5 && p.fov < 121, `${id} fov fuera de rango: ${p.fov}`);
  }
});

test("dolly-in: pose base en t=0, la mitad con easing suave y el final a 0,55 de la distancia", () => {
  const c = cam("dolly-in");
  const a = c.en(0), m = c.en(1), z = c.en(2);
  vcerca(a.pos, [0, 0, 10]); vcerca(a.target, [0, 0, 0]); cerca(a.fov, 40); cerca(a.roll, 0);
  vcerca(m.pos, [0, 0, 7.75]); vcerca(z.pos, [0, 0, 5.5]); vcerca(z.target, [0, 0, 0]); cerca(z.fov, 40);
  cerca(a.foco, 10); cerca(z.foco, 5.5, 1e-6, "el foco sigue al sujeto");
});

test("dolly-out, truck, pedestal: desplazamientos exactos al final", () => {
  vcerca(pose("dolly-out", 2).pos, [0, 0, 16]);
  vcerca(pose("truck-der", 2).pos, [3.5, 0, 10]); vcerca(pose("truck-der", 2).target, [3.5, 0, 0]);
  vcerca(pose("truck-izq", 2).pos, [-3.5, 0, 10]);
  vcerca(pose("pedestal-arriba", 2).pos, [0, 2.5, 10]); vcerca(pose("pedestal-arriba", 2).target, [0, 2.5, 0]);
  vcerca(pose("pedestal-abajo", 2).pos, [0, -2.5, 10]);
  vcerca(pose("truck-der", 1).pos, [1.75, 0, 10], 1e-6, "mitad con suave = 0,5");
});

test("paneo y tilt giran el objetivo sin mover la cámara", () => {
  const p = pose("paneo", 2), a = 22 * Math.PI / 180;
  vcerca(p.pos, [0, 0, 10]); vcerca(p.target, [10 * Math.sin(a), 0, 10 - 10 * Math.cos(a)]);
  const izq = pose("paneo", 2, { grados: -22 }); cerca(izq.target[0], -p.target[0]);
  const t = pose("tilt", 2), b = 14 * Math.PI / 180;
  vcerca(t.pos, [0, 0, 10]); vcerca(t.target, [0, 10 * Math.sin(b), 10 - 10 * Math.cos(b)]);
  vcerca(pose("paneo", 0).target, [0, 0, 0]);
});

test("órbita y arco mantienen la distancia al sujeto; la órbita termina a 120°", () => {
  const o = pose("orbita", 2), g = 120 * Math.PI / 180;
  vcerca(o.pos, [10 * Math.sin(g), 0, 10 * Math.cos(g)]); vcerca(o.target, [0, 0, 0]);
  for (const t of [0.3, 0.9, 1.5]) cerca(Math.hypot(...pose("orbita", t).pos), 10, 1e-9, "radio de la órbita");
  const a = pose("arco", 2); assert.ok(a.pos[1] > 1 && a.pos[0] > 5, "el arco sube y gira"); cerca(Math.hypot(...a.pos), 9, 1e-9);
  vcerca(pose("orbita", 2, { grados: 180 }).pos, [0, 0, -10], 1e-6);
});

test("grúa sube y se aleja mirando al mismo punto", () => {
  const p = pose("grua", 2); vcerca(p.pos, [0, 5.5, 12]); vcerca(p.target, [0, 0, 0]);
});

test("dolly zoom: el sujeto mantiene su tamaño (r·tan(fov/2) constante) mientras el fov se abre", () => {
  const c = cam("dolly-zoom"), k0 = 10 * Math.tan(20 * Math.PI / 180);
  for (const t of [0, 0.4, 1, 1.6, 2]) { const p = c.en(t), r = Math.hypot(...p.pos); cerca(r * Math.tan(p.fov * Math.PI / 360), k0, 1e-9, `t=${t}`); }
  const f = c.en(2); vcerca(f.pos, [0, 0, 4.5]); cerca(f.fov, 77.9334394, 1e-6); cerca(f.foco, 4.5);
  assert.ok(c.en(1).fov > c.en(0).fov && c.en(2).fov > c.en(1).fov);
  const fuera = pose("dolly-zoom", 2, { direccion: "out" }); assert.ok(fuera.pos[2] > 10 && fuera.fov < 40);
});

test("seguimiento: el objetivo sigue la ruta y la cámara llega con un pequeño retraso", () => {
  const ruta = { puntos: [[-4, 0, 0], [4, 0, 0]], easing: "lineal", retraso: 0.5 };
  const c = cam("seguimiento", ruta);
  vcerca(c.en(0).target, [-4, 0, 0]); vcerca(c.en(1).target, [0, 0, 0]); vcerca(c.en(2).target, [4, 0, 0]);
  cerca(c.en(1).pos[0], -2, 1e-9, "retraso de 0,5 s: la cámara está donde estaba el objetivo en t=0,5");
  const f = cam("seguimiento", { objetivo: (t: number) => [t, 1, 0], retraso: 0 }); vcerca(f.en(1.5).target, [1.5, 1, 0]);
});

test("rack focus: el foco pasa de cerca a lejos con desenfoque activo", () => {
  const c = cam("rack-focus"); const a = c.en(0), z = c.en(2);
  cerca(a.foco, 6.5); cerca(z.foco, 16); cerca(a.apertura, 1); cerca(c.en(1).foco, 11.25, 1e-9);
  const manual = cam("rack-focus", { foco: [3, 5], apertura: 0.5 }); cerca(manual.en(2).foco, 5); cerca(manual.en(0).apertura, 0.5);
  cerca(pose("dolly-in", 1).apertura, 0, 1e-12, "sin apertura no hay desenfoque");
});

test("cámara en mano: determinista por semilla, acotada y distinta por semilla y por instante", () => {
  const a = cam("mano-alzada", { semilla: 5 }), b = cam("mano-alzada", { semilla: 5 }), c = cam("mano-alzada", { semilla: 6 });
  assert.deepEqual(a.en(0.7), b.en(0.7)); assert.notDeepEqual(a.en(0.7), c.en(0.7)); assert.notDeepEqual(a.en(0.7), a.en(0.8));
  for (let i = 0; i <= 40; i++) { const p = a.en(i * 0.05); assert.ok(Math.abs(p.pos[0]) <= 10 * 0.012 + 1e-9 && Math.abs(p.pos[1]) <= 10 * 0.012 + 1e-9, "temblor dentro del tope"); assert.ok(Math.abs(p.roll) < 0.02); }
  assert.deepEqual(C.crear({ movimiento: "mano-alzada", duracion: 2, semilla: "abc" }).en(1), C.crear({ movimiento: "mano-alzada", duracion: 2, semilla: "abc" }).en(1));
  const sobre = cam("dolly-in", { mano: 1, semilla: 5 }).en(1); assert.ok(Math.abs(sobre.pos[2] - 7.75) > 1e-6 || Math.abs(sobre.pos[0]) > 1e-6, "el temblor se suma a cualquier movimiento");
  const amp = (k: number) => Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(cam("mano-alzada", { semilla: 5, intensidad: k }).en(i * 0.03).pos[0])));
  assert.ok(amp(3) > amp(1) * 2);
});

test("empuje a punto, revelado lateral y push-in con overshoot", () => {
  const e = pose("empuje-a-punto", 2, { punto: [2, 1, 0] });
  vcerca(e.target, [2, 1, 0]); cerca(Math.hypot(e.pos[0] - 2, e.pos[1] - 1, e.pos[2]), 3, 1e-9, "termina a 0,3 D del punto");
  vcerca(pose("empuje-a-punto", 0).pos, [0, 0, 10]);
  const r0 = pose("revelado-lateral", 0), r1 = pose("revelado-lateral", 2);
  vcerca(r0.pos, [-4.5, 0, 10]); vcerca(r0.target, [-2.5, 0, 0]); vcerca(r1.pos, [1, 0, 10]); vcerca(r1.target, [0, 0, 0]);
  const c = cam("push-in-overshoot"); vcerca(c.en(2).pos, [0, 0, 6]);
  const minZ = Math.min(...Array.from({ length: 41 }, (_, i) => c.en(i * 0.05).pos[2]));
  assert.ok(minZ < 5.7, `el overshoot pasa de la meta (mínimo ${minZ})`);
});

test("un movimiento es una función pura de t: mismo (opciones, t) = mismos números; t fuera de rango se acota", () => {
  for (const id of C.LISTA.map(m => m.id)) { assert.deepEqual(pose(id, 0.77, { semilla: 9 }), pose(id, 0.77, { semilla: 9 }), id); assert.deepEqual(pose(id, -3, { semilla: 9 }), pose(id, 0, { semilla: 9 }), id); }
  for (const id of ["dolly-in", "orbita", "grua", "empuje-a-punto"]) assert.deepEqual(pose(id, 99), pose(id, 2), id);
  vcerca(pose("dolly-in", 1, { intensidad: 0 }).pos, [0, 0, 10], 1e-9, "intensidad 0 = sin movimiento");
  assert.equal(C.crear({ movimiento: "no-existe", duracion: 1 }).id, "fija");
  vcerca(C.crear({ movimiento: "dolly-in", duracion: 1, base: { pos: [0, 0, 20], target: [0, 0, 0], fov: 30 } }).en(1).pos, [0, 0, 11], 1e-9);
});

test("easings: 0→0 y 1→1; out-back rebasa 1; in-cubic arranca lento", () => {
  for (const [n, f] of Object.entries(C.EASINGS)) { cerca(f(0), 0, 1e-9, n); cerca(f(1), 1, 1e-9, n); }
  assert.ok(C.EASINGS["out-back"](0.8) > 1); assert.ok(C.EASINGS["in-cubic"](0.5) < 0.2); cerca(C.EASINGS.suave(0.5), 0.5);
  cerca(pose("dolly-in", 1, { easing: "lineal" }).pos[2], 10 * (1 - 0.45 * 0.5), 1e-12);
});

test("los 9 movimientos 2D del motor tienen equivalente 3D y entran por nombre (con o sin tilde)", () => {
  const dos = { acercar: "dolly-in", alejar: "dolly-out", izquierda: "truck-izq", derecha: "truck-der", arriba: "pedestal-arriba", abajo: "pedestal-abajo", orbita: "orbita", sacudida: "mano-alzada", ninguna: "fija" };
  for (const [n2, n3] of Object.entries(dos)) { assert.equal(C.desde2D(n2).movimiento, n3, n2); assert.equal(camara3dDe2d(n2).movimiento, n3); assert.ok(C.LISTA.some(m => m.id === n3)); assert.equal(C.crear({ movimiento: n2, duracion: 1 }).id, n3); }
  assert.equal(C.desde2D("Órbita").movimiento, "orbita"); assert.equal(C.desde2D("¿?").movimiento, "fija");
  assert.equal(C.desde2D("sacudida").intensidad, 2.6);
  const sac = C.crear({ movimiento: "sacudida", duracion: 2, semilla: 1 }); assert.equal(sac.id, "mano-alzada"); assert.notDeepEqual(sac.en(0.5), sac.en(0.6));
  assert.equal(C.desde2D("acercar", { intensidad: 0.5 }).intensidad, 0.5);
});

// ---------------------------------------------------------------- estilos
test("estilos: anime y papel con valores por defecto, topes y errores claros", () => {
  assert.deepEqual(Object.keys(E.ESTILOS).sort(), ["anime", "neutro", "papel"]); assert.deepEqual([...ESTILOS_3D].sort(), ["anime", "neutro", "papel"]);
  const n = E.normalizarEstilo("neutro", { vineta: 5, impactos: [{ at: 1 }] }).valor!; assert.equal(n.dosesFps, 0); assert.equal(n.vineta, 1); assert.equal(n.impactos[0].cuadros, 3); assert.equal(n.contorno, undefined);
  const a = E.normalizarEstilo("anime", {});
  assert.ok(a.ok); assert.equal(a.valor!.tonos, 3); assert.equal(a.valor!.dosesFps, 12); assert.deepEqual(a.valor!.contorno.color, [0, 0, 0]); assert.equal(a.valor!.velocidad, null); assert.deepEqual(a.valor!.impactos, []);
  const t = E.normalizarEstilo("anime", { tonos: 9, contorno: { grosor: 5, color: [2, -1, 0.5] }, dosesFps: 1 }).valor!;
  assert.equal(t.tonos, 5); assert.equal(t.contorno.grosor, 0.02); assert.deepEqual(t.contorno.color, [1, 0, 0.5]); assert.equal(t.dosesFps, 6);
  const p = E.normalizarEstilo("papel", {}).valor!;
  assert.equal(p.borde, 9); assert.equal(p.sombra.opacidad, 0.38); assert.equal(p.stopMotionFps, 10); assert.equal(p.balanceo.hz, 0.35);
  assert.equal(E.normalizarEstilo("papel", { borde: 99 }).valor!.borde, 30); assert.equal(E.normalizarEstilo("papel", { sombra: { opacidad: 7 } }).valor!.sombra.opacidad, 1);
  const mal = E.normalizarEstilo("acuarela", {}); assert.equal(mal.ok, false); assert.match(mal.errores[0], /acuarela.*anime, neutro, papel/);
  const v = E.normalizarEstilo("anime", { velocidad: { modo: "espiral" }, impactos: [{ cuadros: 3 }] }); assert.equal(v.ok, false); assert.equal(v.errores.length, 2);
});

test("impact frame: 3 cuadros desde el golpe (umbral, líneas negras, líneas blancas); 2 y 4 cuadros", () => {
  const im = [{ at: 1.6, cuadros: 3 }], f = (i: number) => E.faseImpacto(i / 30, 30, im);
  assert.equal(f(47).activa, false); assert.equal(f(51).activa, false);
  assert.deepEqual([f(48), f(49), f(50)].map(x => x.modo), ["umbral", "lineas-negras", "lineas-blancas"]);
  assert.deepEqual([f(48), f(49), f(50)].map(x => [x.k, x.n]), [[0, 3], [1, 3], [2, 3]]);
  const dos = [{ at: 1, cuadros: 2 }]; assert.equal(E.faseImpacto(30 / 30, 30, dos).activa, true); assert.equal(E.faseImpacto(31 / 30, 30, dos).modo, "lineas-negras"); assert.equal(E.faseImpacto(32 / 30, 30, dos).activa, false);
  assert.equal(E.faseImpacto(33 / 30, 30, [{ at: 1, cuadros: 4 }]).modo, "flash");
  assert.equal(E.faseImpacto(0.5, 30, []).activa, false); assert.equal(E.faseImpacto(0.5, 30, undefined).activa, false);
  assert.equal(E.normalizarImpactos([{ at: 1, cuadros: 9 }, { at: 0.5, cuadros: 1 }, { at: -1 }]).map(x => x.cuadros).join(), "2,4");
  assert.deepEqual(E.normalizarImpactos([{ at: 2 }, { at: 1 }]).map(x => x.at), [1, 2]);
  assert.equal(E.faseImpacto(1.6, 60, im).activa, true); assert.equal(E.faseImpacto(1.6 + 3 / 60, 60, im).activa, false);
});

test("los golpes del plan de sonido (hit, thud) se vuelven impactos; los demás efectos no", () => {
  const sfx = [{ at: 1, type: "whoosh" }, { at: 2.5, type: "hit" }, { at: 2.6, type: "thud" }, { at: 4, type: "thud" }, { at: 5, type: "ding" }];
  assert.deepEqual(impactosDeSfx(sfx), [{ at: 2.5, cuadros: 3 }, { at: 4, cuadros: 3 }]);
  assert.deepEqual(impactosDeSfx(sfx, { tipos: ["ding"], cuadros: 2 }), [{ at: 5, cuadros: 2 }]);
  assert.deepEqual(impactosDeSfx([]), []);
});

test("líneas de velocidad: la intensidad sube, se sostiene y cae; fuera de la ventana es 0", () => {
  const v = E.normalizarVelocidad({ modo: "radial", at: 1, dur: 2, intensidad: 0.8 })!;
  assert.equal(E.envolventeVelocidad(0.9, v), 0); assert.equal(E.envolventeVelocidad(3.1, v), 0); assert.equal(E.envolventeVelocidad(1, v), 0);
  const pico = Math.max(...Array.from({ length: 41 }, (_, i) => E.envolventeVelocidad(1 + i * 0.05, v)));
  cerca(pico, 0.8, 0.02, "pico"); assert.ok(E.envolventeVelocidad(1.3, v) > 0.5 && E.envolventeVelocidad(2.9, v) < 0.1);
  assert.equal(E.envolventeVelocidad(1.5, null), 0); assert.equal(E.normalizarVelocidad(null), null);
  assert.equal(E.normalizarVelocidad({ tinta: "negro" })!.tinta, "negro"); assert.equal(E.normalizarVelocidad({})!.tinta, "blanco");
});

test("contorno de papel: determinista por semilla, irregular y dentro de la caja", () => {
  for (const forma of E.FORMAS) {
    const a = E.contornoPapel(forma, 400, 300, 7, 0.04), b = E.contornoPapel(forma, 400, 300, 7, 0.04), c = E.contornoPapel(forma, 400, 300, 8, 0.04);
    assert.deepEqual(a, b, forma); assert.notDeepEqual(a, c, forma); assert.ok(a.length >= 40, forma);
    for (const [x, y] of a) { assert.ok(x >= -300 * 0.04 - 1 && x <= 400 + 300 * 0.04 + 1 && y >= -300 * 0.04 - 1 && y <= 300 + 300 * 0.04 + 1, `${forma} se sale de la caja: ${x},${y}`); assert.ok(Number.isFinite(x) && Number.isFinite(y)); }
  }
  const lisa = E.contornoPapel("circulo", 200, 200, 1, 0), rug = E.contornoPapel("circulo", 200, 200, 1, 0.1);
  for (const [x, y] of lisa) cerca(Math.hypot(x - 100, y - 100), 100, 1e-9, "sin irregularidad es un círculo");
  assert.ok(Math.max(...rug.map(([x, y]) => Math.abs(Math.hypot(x - 100, y - 100) - 100))) > 3, "con irregularidad se desvía");
});

test("planos 2.5D: fondo, medio y frente salen de las imágenes y los textos de la escena", () => {
  const p = E.planosAuto([{ tipo: "imagen", imagen: "a" }, { tipo: "imagen", imagen: "b" }, { tipo: "texto", texto: "Hola" }, { tipo: "imagen", imagen: "c", capa: "frente" }, { tipo: "forma", z: 0.2 }]);
  assert.deepEqual(p.map(x => x.capa), ["fondo", "medio", "frente", "frente", "medio"]);
  assert.deepEqual(p.map(x => x.z), [-0.6, 0, 0.35, 0.35, 0.2]);
  assert.ok(E.CAPAS.fondo < E.CAPAS.medio && E.CAPAS.medio < E.CAPAS.frente);
});

// ---------------------------------------------------------------- API de enganche
const spec = (): Capa3dSpec => ({ semilla: 3, tomas: [{ dur: 3, estilo: "anime", camara: { movimiento: "dolly-in" }, capas: [{ tipo: "forma", forma: "rect", color: "#fff", cubrir: true, capa: "fondo" }], modelo3d: { id: "robot" } }, { dur: 2.5, estilo: "papel", camara: { movimiento: "acercar" }, capas: [{ tipo: "texto", texto: "Hola" }] }] });

test("validarCapa3d: acepta la escena válida y nombra cada error", () => {
  assert.deepEqual(validarCapa3d(spec()), []); assert.equal(duracionCapa3d(spec()), 5.5);
  assert.match(validarCapa3d({})[0], /tomas/);
  const mal = spec(); (mal.tomas[0] as any).estilo = "oleo"; (mal.tomas[1] as any).dur = 0; mal.tomas[1].camara = { movimiento: "teletransporte" }; (mal.tomas[1].capas![0] as any).tipo = "video";
  const er = validarCapa3d(mal).join(" | "); assert.match(er, /toma 1: estilo «oleo»/); assert.match(er, /toma 2: «dur»/); assert.match(er, /teletransporte/); assert.match(er, /tipo «video»/);
  const f = spec(); (f.tomas[0].capas![0] as any).forma = "estrella"; assert.match(validarCapa3d(f).join(), /forma «estrella»/);
});

test("htmlCapa3d: HTML autosuficiente (librerías incrustadas, sin <script src>) y la definición del formato apunta a archivos reales", () => {
  const html = htmlCapa3d(path.join(raiz, "media/video"));
  assert.ok(!/<script src=/.test(html)); assert.ok(html.includes("PraderaEscena3D.crear") && html.includes("PraderaCamara3D") && html.includes("PraderaEstilos3D") && html.includes("OutlineEffect"));
  assert.ok(html.includes('<canvas id="stage"'));
  for (const f of CAPA3D_LIBS) assert.ok(fs.existsSync(path.join(raiz, "media/video", f)), f);
  assert.equal(FORMATO_CAPA3D.id, "capa3d"); assert.deepEqual([...FORMATO_CAPA3D.estilos].sort(), ["anime", "neutro", "papel"]); assert.ok(MOVIMIENTOS_3D.length >= 16);
});

// ---------------------------------------------------------------- integración con el guion y el motor
const cat = catalogo(path.join(raiz, "media/video"));
const guionMixto = (extra: Record<string, unknown> = {}) => ({
  version: 1, aspecto: "9:16", red: "generico", estilo: "neon",
  escenas: [
    { formato: "gancho", dur: 3, camara: "paralaje", datos: { frase: "Mira esto con *profundidad*" } },
    escenaCapa3d({ estilo: "anime", impactos: [{ at: 2, cuadros: 3 }], velocidad: { modo: "radial", at: 1.7, dur: 1 }, camara3d: { movimiento: "push-in-overshoot" }, planos: [{ tipo: "forma", forma: "rect", color: "acento", cubrir: true, capa: "fondo" }], modelo: { id: "robot", clip: "celebrate", alto: 4 } }, { dur: 3.6 }),
    { formato: "dato", dur: 3.4, camara: "empuje-dato", datos: { titular: "Pedidos", valor: 1280, unidad: "pedidos" } },
    escenaCapa3d({ estilo: "papel", planos: [{ tipo: "forma", forma: "colina", color: "acento2", ancho: 30, alto: 6, y: -3 }, { tipo: "texto", texto: "PAPEL", alto: 1.2, z: -0.05 }] }, { dur: 3.4, camara: "acercar" }),
  ], ...extra,
});

test("el formato capa3d está en el catálogo y un guion mixto (2D + anime + papel) valida y compila con sus escenas 3D en la misma línea de tiempo", () => {
  assert.ok(cat.formatos.capa3d); assert.ok(cat.formatos.capa3d.durMin >= 2);
  const v = validarGuion(guionMixto(), cat); assert.ok(v.ok, v.errores.join(" ")); assert.deepEqual(v.avisos, []);
  const c = compilarGuion(v.guion!, { cat });
  assert.deepEqual(c.escenas.map(e => e.formato), ["gancho", "capa3d", "dato", "capa3d"]);
  assert.ok(c.escenas[1].ini > 0 && c.escenas[3].ini > c.escenas[2].ini, "las escenas 3D ocupan tiempo normal en la línea de tiempo");
  assert.equal(c.escenas[3].camara, "acercar"); assert.equal(c.escenas[0].camara, "paralaje");
  assert.equal(usaCapa3d(v.guion!), true); assert.equal(usaCapa3d({ ...v.guion!, escenas: [v.guion!.escenas[0]] }), false);
  assert.deepEqual(modelos3dDe(v.guion!), ["robot"]);
});

test("validación del formato capa3d: errores que dicen qué arreglar y avisos de lo que se ignora", () => {
  const err = (datos: Record<string, unknown>, estilo = "anime") => { const v = validarGuion({ ...guionMixto(), escenas: [escenaCapa3d({ estilo, ...datos } as never)] }, cat); return v.errores.join(" | "); };
  assert.match(err({ planos: [{ tipo: "imagen" }] }), /plano 1.*necesita «imagen»/); assert.match(err({ planos: [{ tipo: "texto", alto: 2 }] }), /necesita «texto»/);
  assert.match(err({ planos: [{ tipo: "forma", forma: "colina" }] }), /falta «alto»/); assert.match(err({ planos: [{ tipo: "forma", alto: 2 }] }), /necesita «forma»/);
  assert.match(err({}), /escena está vacía/); assert.match(err({ planos: [{ tipo: "forma", forma: "rect", cubrir: true }], camara3d: { movimiento: "teletransporte" } }), /teletransporte.*dolly-in/);
  assert.match(err({ planos: [{ tipo: "forma", forma: "rect", cubrir: true }], velocidad: { modo: "espiral" } }), /radial.*lineal/);
  assert.match(err({ planos: [{ tipo: "forma", forma: "rect", cubrir: true }] }, "oleo"), /estilo|oleo/);
  const av = validarGuion({ ...guionMixto(), escenas: [escenaCapa3d({ estilo: "papel", planos: [{ tipo: "forma", forma: "rect", cubrir: true }], impactos: [{ at: 1 }], velocidad: { at: 1 } }, { dur: 3 })] }, cat);
  assert.ok(av.ok, av.errores.join(" ")); assert.match(av.avisos.join(" "), /impact frames solo funcionan en los estilos anime y neutro/); assert.match(av.avisos.join(" "), /líneas de velocidad solo funcionan/);
  const corto = validarGuion({ ...guionMixto(), escenas: [escenaCapa3d({ planos: [{ tipo: "forma", forma: "rect", cubrir: true }] }, { dur: 1 })] }, cat); assert.match(corto.avisos.join(" "), /subió/);
});

test("cámaras: en una escena 3D la cámara 2D se traduce y una 3D vale; en una escena 2D una cámara solo-3D se cambia por su equivalente con aviso", () => {
  const g = (formato: string, camara: string, datos: Record<string, unknown>) => validarGuion({ ...guionMixto(), escenas: [{ formato, camara, dur: 3, datos }] }, cat);
  const d3 = { planos: [{ tipo: "forma", forma: "rect", cubrir: true }] };
  assert.equal(g("capa3d", "grua", d3).guion!.escenas[0].camara, "grua"); assert.equal(g("capa3d", "orbita", d3).guion!.escenas[0].camara, "orbita"); assert.equal(g("capa3d", "ninguna", d3).guion!.escenas[0].camara, "ninguna");
  const dos = g("gancho", "arco", { frase: "Hola" }); assert.ok(dos.ok); assert.equal(dos.guion!.escenas[0].camara, "orbita"); assert.match(dos.avisos.join(" "), /«arco» es una cámara 3D.*equivalente «orbita»/);
  assert.equal(g("gancho", "revelado-lateral", { frase: "Hola" }).guion!.escenas[0].camara, "derecha"); assert.equal(g("gancho", "rack-focus", { frase: "Hola" }).guion!.escenas[0].camara, "foco");
  assert.equal(g("gancho", "acercar", { frase: "Hola" }).avisos.length, 0);
  const mal = g("gancho", "volar", { frase: "Hola" }); assert.equal(mal.ok, false); assert.match(mal.errores.join(" "), /volar/);
  for (const id of CAMARAS_3D) { const eq = C.a2D(id); assert.ok(eq && eq.length, id); }
  for (const n2 of ["paralaje", "foco", "empuje-dato", "paneo-inercia", "temblor-mano", "seguimiento"]) assert.notEqual(C.crear({ movimiento: n2, duracion: 2 }).id, "fija", n2);
});

test("el motor conoce la capa 3D: sus librerías están en VIDEO_LIBS, la escena de fábrica existe y el Director la tiene documentada", () => {
  for (const f of CAPA3D_LIBS) assert.ok((VIDEO_LIBS as readonly string[]).includes(f), `${f} falta en VIDEO_LIBS`);
  assert.ok((VIDEO_SCENES as readonly string[]).includes("capa3d")); assert.ok(fs.existsSync(path.join(raiz, "media/video/escenas/capa3d.html")));
  assert.match(fs.readFileSync(path.join(raiz, "media/video/escenas/guion.html"), "utf8"), /pradera-capa3d\.js/);
  const doc = docGuionVideo(cat);
  assert.match(doc, /ESCENA 3D \(formato "capa3d"/); assert.match(doc, /ACCIÓN y golpes/); assert.match(doc, /3-5× el render/); assert.match(doc, /push-in-overshoot/); assert.match(doc, /impactos/);
  assert.match(doc, /- capa3d \(/);
  const video = fs.readFileSync(path.join(raiz, "src/runner/video.ts"), "utf8"); assert.match(video, /--enable-unsafe-swiftshader/);
});

// ---------------------------------------------------------------- en el navegador (Chrome sin cabeza): la escena 3D dentro del video y su medición
test("navegador: un guion mixto se dibuja con la escena 3D entre las 2D, es determinista, se mueve y su hoja de contacto mide bien (sin falsos «quieto» ni «texto cortado»; el texto 3D cortado sí se detecta)", async () => {
  const guion = () => validarGuion(guionMixto({ fps: 30 }), cat).guion!;
  const tiempos = [1, 4.6, 5.5, 8.5, 11.5];
  // (el cuadro de WebGL entra al lienzo 2D por readPixels→putImageData: con drawImage el texto 2D posterior salía ±1 nivel distinto entre sesiones)
  const a = await probeGuiones([{ guion: guion(), times: tiempos }]), b = await probeGuiones([{ guion: guion(), times: tiempos }]);
  assert.ok(a.results[0].ok, a.results[0].error); assert.ok(b.results[0].ok, b.results[0].error);
  const ha = a.results[0].frames.map(f => f.hash), hb = b.results[0].frames.map(f => f.hash);
  assert.deepEqual(ha, hb, "mismas huellas de píxeles en dos sesiones (incluye las escenas 3D)");
  assert.ok(new Set(ha).size === ha.length, "cada instante se ve distinto (la cámara y la animación 3D se mueven)");
  const h = await hojaDeContacto(guion(), { archivo: path.join(raiz, "test/.out/hoja-capa3d.jpg") });
  // 2026-11-21: «movimiento-real» separa lo que de verdad se mueve de la cámara: las dos escenas 3D cuentan como movimiento real; las tarjetas 2D (gancho, dato) no
  const fallas = h.metricas.reglas.filter(r => !r.ok && !r.aviso).map(r => r.id);
  assert.deepEqual(fallas.filter(id => id !== "movimiento-real"), [], h.metricas.resumen);
  const mv = h.metricas.movimiento!; assert.ok(mv && mv.escenas.filter(e => e.formato === "capa3d").every(e => e.real >= 0.5), JSON.stringify(mv?.escenas));
  assert.ok(h.metricas.quieto.pct <= 10, `quieto ${h.metricas.quieto.pct} %`); assert.deepEqual(h.metricas.texto.cortado, []);
  assert.ok(h.hoja && fs.statSync(h.hoja).size > 5000);
  // un texto 3D que sale del cuadro se detecta: ancho 5,6 en 9:16 y un texto de ~11 unidades
  const corto = validarGuion({ ...guionMixto(), escenas: [escenaCapa3d({ estilo: "papel", planos: [{ tipo: "forma", forma: "rect", color: "acento", cubrir: true, capa: "fondo" }, { tipo: "texto", texto: "TEXTO MUY LARGO FUERA", alto: 3, z: 0 }] }, { dur: 3 })] }, cat).guion!;
  const hc = await hojaDeContacto(corto, {});
  assert.ok(hc.metricas.texto.cortado.length > 0 || hc.metricas.texto.fueraZonaSegura.length > 0, "el texto 3D que no cabe se mide");
});
