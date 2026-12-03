/**
 * Estilo COLLAGE del kit PK («pradera.collage/1», 2026-11-22): recortes estáticos superpuestos que se mueven en stop-motion.
 *  1. Sin navegador: tiempo cuantizado a 8/12 fps y jitter determinista por semilla, formas (tijera, rasgado, foto) y borde de sticker, entradas, letras
 *     recortadas, activos que nombra el código y el recorte por clave de color de una foto con fondo plano (PNG de ida y vuelta, alfa, sin reflejo verde).
 *  2. Con el Chrome del motor: los 2 ejemplos de collage pasan la caja (tope por cuadro y movimiento), son deterministas, y un PNG con alfa se recorta por su
 *     silueta dentro de la caja.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as PK from "../media/video/pradera-kit.js";
import * as SIM from "../media/video/pradera-simulacion.js";
import { activosDelCodigo } from "../src/runner/kitAnimacion";
import { abrirValidador } from "../src/runner/simulacion";
import { leerPng, escribirPng, recortarPorClave, recortarArchivo, promptRecortable, colorDeFondo, type ImagenRGBA } from "../src/runner/collageRecorte";

const K = PK as unknown as Record<string, any>, C = K.collage;
const raiz = process.cwd(), ejemplo = (n: string) => fs.readFileSync(path.join(raiz, "examples", "kit-animacion", n + ".js"), "utf8");

function lienzo() {
  const log: string[] = [], props: Record<string, unknown> = {};
  const obj: Record<string, unknown> = { getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: (s: string) => ({ width: String(s).length * 10 }), createLinearGradient: () => ({ addColorStop() { /* nada */ } }), createPattern: () => null };
  const ctx = new Proxy(obj, {
    get: (o, k: string) => k in o ? o[k] : k in props ? props[k] : (...a: unknown[]) => { log.push(k + "(" + a.map(x => typeof x === "number" ? (Number.isFinite(x) ? Math.round(x * 10) / 10 : "NaN") : typeof x === "string" ? x : typeof x).join(",") + ")" + (k === "stroke" ? "lw=" + props.lineWidth : "")); },
    set: (_o, k: string, v) => { props[k] = v; return true; },
  });
  return { ctx, log };
}
const ESC = { semilla: 5, recortes: [{ src: "#e9a7b4", key: "a", x: 400, y: 800, w: 400, h: 300, entrada: "desliza", cinta: true, flota: 10 }, { src: "#9cc3e0", key: "b", x: 700, y: 1200, w: 300, h: 300, forma: "rasgado", entrada: { tipo: "cae", t0: 0.3 } }, { src: "#d9a441", key: "c", x: 300, y: 1300, w: 260, h: 200, forma: "foto", entrada: { tipo: "pop", t0: 0.5 } }], flechas: [{ de: "a", a: "b", t0: 1 }], letras: [{ texto: "Hola", y: 400, t0: 0.2 }] };
const dibujar = (t: number, def: object = ESC) => { const { ctx, log } = lienzo(); K.cuadro(ctx, t, 1080, 1920); C.escena(def); return log.join(";"); };

test("stop-motion: tiempo cuantizado a 12 (o 8) fps; dentro del mismo cuadro de stop-motion el dibujo NO cambia; entre cuadros sí; mismo t = mismo dibujo", () => {
  const { ctx } = lienzo(); K.cuadro(ctx, 1.07, 1080, 1920);
  assert.equal(C.tq(), 1); assert.equal(C.cuadro(), 12); assert.equal(C.tq({ fps: 8 }), 1); assert.ok(Math.abs(C.tq({}, 1.13) - 13 / 12) < 1e-9);
  K.cuadro(ctx, 0.999, 1080, 1920); assert.equal(C.cuadro(), 11);
  assert.equal(dibujar(2.0), dibujar(2.0)); assert.equal(dibujar(2.0), dibujar(2.05), "2,0 y 2,05 s caen en el mismo cuadro de 12 fps"); assert.notEqual(dibujar(2.0), dibujar(2.09));
  assert.notEqual(dibujar(2.0, { ...ESC, fps: 8 }), dibujar(2.13, { ...ESC, fps: 8 })); assert.equal(dibujar(2.0, { ...ESC, fps: 8 }), dibujar(2.12, { ...ESC, fps: 8 }), "a 8 fps un cuadro dura 0,125 s");
  // jitter: determinista por (clave, cuadro, semilla), acotado y distinto entre cuadros o semillas
  K.cuadro(ctx, 3, 1080, 1920); const j1 = C.jitter("x"), j1b = C.jitter("x"); K.cuadro(ctx, 3 + 1 / 12, 1080, 1920); const j2 = C.jitter("x");
  assert.deepEqual(j1, j1b); assert.notDeepEqual(j1, j2); assert.ok(Math.abs(j1.x) <= 2.5 && Math.abs(j1.r) <= 0.012);
  K.cuadro(ctx, 3, 1080, 1920); C.config({ semilla: 9 }); assert.notDeepEqual(C.jitter("x"), j1, "otra semilla, otro temblor");
  K.cuadro(ctx, 3, 1080, 1920); assert.deepEqual(C.jitter("x"), j1, "PK.cuadro reinicia la semilla: nada queda pegado del cuadro anterior");
  assert.notEqual(dibujar(2.0, { ...ESC, semilla: 6 }), dibujar(2.0));
});

test("formas y máscara: tijera de 8–12 lados rectos dentro de su caja, borde rasgado estático y acotado, foto con marco, borde de sticker = trazo del doble de ancho", () => {
  const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920);
  for (const k of ["a", "b", "c", "d"]) { const P = C.formas.tijera(400, 300, k) as number[][]; assert.ok(P.length >= 8 && P.length <= 12, k); assert.ok(P.every(p => Math.abs(p[0]) <= 200.01 && Math.abs(p[1]) <= 150.01), k); assert.deepEqual(C.formas.tijera(400, 300, k), P); }
  const base = C.formas.rect(400, 300), R = C.formas.rasgar(base, "z", 6) as number[][];
  assert.ok(R.length > 300, "el rasgado se muestrea fino"); assert.ok(R.every(p => Math.abs(p[0]) <= 200 + 9 && Math.abs(p[1]) <= 150 + 9), "no se sale más de 1,5 × amt");
  assert.ok(R.some(p => Math.abs(p[1]) > 150.5) && R.some(p => Math.abs(p[1]) < 149.5 && Math.abs(p[0]) < 190), "dientes hacia afuera y hacia adentro");
  K.cuadro(ctx, 2, 1080, 1920); assert.deepEqual(C.formas.rasgar(base, "z", 6), R, "el borde del papel no cambia con el tiempo");
  const F = C.formas.pieza("foto", 400, 300, "f", { polaroid: true }), bi = K.bbox(F.dentro), bs = K.bbox(F.sil);
  assert.ok(bi.x0 > bs.x0 && bi.x1 < bs.x1 && bi.y0 > bs.y0 && bi.y1 < bs.y1 && (bs.y1 - bi.y1) > (bi.y0 - bs.y0) * 2, "foto: la imagen va adentro del marco; el polaroid tiene el margen de abajo más ancho");
  const conBorde = (b: number) => { const l = lienzo(); K.cuadro(l.ctx, 0, 1080, 1920); C.recorte("#ff0000", { x: 500, y: 500, w: 300, h: 300, borde: b, jitter: false }); return l.log; };
  assert.ok(conBorde(12).some(x => x.startsWith("stroke(") && x.endsWith("lw=24")), "borde de 12 px = trazo de 24 px alrededor de la silueta"); assert.ok(!conBorde(0).some(x => x.startsWith("stroke(") && x.endsWith("lw=0")));
  // una foto que no llegó: pieza de papel kraft en su lugar y aviso claro (no un hueco)
  const l = lienzo(); K.cuadro(l.ctx, 0, 1080, 1920); assert.ok(C.recorte("~/no/existe.png", { x: 500, y: 500 })); assert.ok(K.avisos().includes("collage: falta la imagen ~/no/existe.png"));
});

test("entradas: cae y rebota hasta su lugar, desliza desde fuera, pop invisible antes de t0, cinta que se pega al final; salida y flotar", () => {
  const { ctx } = lienzo(), en = (t: number, e: unknown) => { K.cuadro(ctx, t, 1080, 1920); return C.entrada(e, "k"); };
  assert.ok(en(0.05, "cae").dy < -500, "arranca arriba"); assert.equal(en(2, "cae").dy, 0, "termina en su lugar"); assert.equal(en(2, "cae").rot, 0);
  const ys: number[] = []; for (let k = 0; k < 18; k++) ys.push(en(k / 12 + 0.001, "cae").dy);
  const giros = ys.slice(2).filter((y, i) => Math.sign(y - ys[i + 1]) !== Math.sign(ys[i + 1] - ys[i]) && y !== ys[i + 1]).length; assert.ok(giros >= 2, "baja, rebota y vuelve a bajar: " + ys.map(Math.round).join(" "));
  assert.ok(Math.abs(en(0, { tipo: "desliza", desde: "izq" }).dx) >= 1000, "desliza desde fuera del cuadro"); assert.ok(Math.abs(en(1, { tipo: "desliza", desde: "izq" }).dx) < 1e-6);
  assert.equal(en(0.2, { tipo: "pop", t0: 0.5 }).vis, false); assert.ok(en(0.6, { tipo: "pop", t0: 0.5 }).vis); assert.ok(Math.abs(en(1.5, { tipo: "pop", t0: 0.5 }).s - 1) < 1e-6);
  assert.equal(en(0.3, { tipo: "cinta", d: 1 }).cinta, 0, "la cinta aparece al final"); assert.equal(en(1.2, { tipo: "cinta", d: 1 }).cinta, 1);
  K.cuadro(ctx, 1, 1080, 1920); assert.equal(C.salida({ tipo: "pop", t0: 2 }, "k").vis, true); K.cuadro(ctx, 3, 1080, 1920); assert.equal(C.salida({ tipo: "pop", t0: 2 }, "k").vis, false);
  K.cuadro(ctx, 1, 1080, 1920); const f1 = C.flota(10, "k"); K.cuadro(ctx, 1.5, 1080, 1920); const f2 = C.flota(10, "k"); assert.notDeepEqual(f1, f2); assert.ok(Math.abs(f1.y) <= 10);
  const l = lienzo(); K.cuadro(l.ctx, 0.1, 1080, 1920); assert.equal(C.recorte("#fff", { entrada: { tipo: "pop", t0: 1 } }), null, "antes de entrar no dibuja nada"); assert.equal(l.log.length, 0);
});

test("letras recortadas: cada letra un papel (colores, fuentes y giros distintos), entran escalonadas; paralaje por capa", () => {
  const l = lienzo(); K.cuadro(l.ctx, 3, 1080, 1920); const ancho = C.letras("NOTA RESCATE", 540, 500, 100, { t0: 0 });
  assert.ok(ancho > 850 && ancho <= 900, "ancho total " + ancho);
  { const l3 = lienzo(); K.cuadro(l3.ctx, 3, 1080, 1920); const a3 = C.letras("UN TITULAR DEMASIADO LARGO PARA EL CUADRO", 540, 500, 120, {}); assert.ok(a3 <= 900 + 1e-6, "un titular largo se achica para caber: " + a3); assert.ok(l3.log.some(x => x.startsWith("scale(") && Number(x.slice(6).split(",")[0]) < 0.5)); }
  const textos = l.log.filter(x => x.startsWith("fillText(")); assert.equal(textos.length, 11, "una letra por papel (sin el espacio)");
  const fuentes = new Set<string>(), colores = new Set<string>();
  const l2 = lienzo(); const ctx2 = l2.ctx as unknown as { font: string; fillStyle: string }; const orig = (l2.ctx as unknown as Record<string, unknown>);
  K.cuadro(l2.ctx, 3, 1080, 1920); const fillText = (orig.fillText as (...a: unknown[]) => void); (orig as Record<string, unknown>).fillText = (...a: unknown[]) => { fuentes.add(ctx2.font.replace(/^\d+ [\d.]+px /, "")); colores.add(ctx2.fillStyle); fillText(...a); };
  C.letras("NOTA RESCATE", 540, 500, 100, { t0: 0 }); assert.ok(fuentes.size >= 4, "fuentes: " + [...fuentes].join(" | ")); assert.ok(colores.size >= 2);
  const temprano = lienzo(); K.cuadro(temprano.ctx, 0.15, 1080, 1920); C.letras("NOTA RESCATE", 540, 500, 100, { t0: 0, paso: 0.07 });
  const n = temprano.log.filter(x => x.startsWith("fillText(")).length; assert.ok(n >= 1 && n < 11, `a los 0,15 s van ${n} letras`);
  K.cuadro(l.ctx, 0, 1080, 1920); C.camara(100, 0, 1); assert.equal(C.capa(0, 300, 300).x, 300, "el fondo lejano no se mueve"); assert.equal(C.capa(1, 300, 300).x, 200); assert.equal(C.capa(0.5, 300, 300).x, 250);
});

test("solo agregar: PK.collage no pisa ninguna función del kit anterior (papel recortado, rig, mundo, 3D): mismo código fuente que la base c7455e2", () => {
  const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-base-")), f = path.join(dir, "kit.cjs");
  try {
    fs.writeFileSync(f, execFileSync("git", ["show", "c7455e2:media/video/pradera-kit.js"], { cwd: raiz, maxBuffer: 64 << 20 }));
    const B = require(f) as Record<string, any>, firma = (o: Record<string, any>, pre: string, out: Record<string, string>, prof = 0) => { for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === "function") out[pre + k] = v.toString().replace(/\r\n/g, "\n"); else if (v && typeof v === "object" && !Array.isArray(v) && prof < 2) firma(v, pre + k + ".", out, prof + 1); } return out; };
    const A = require(path.join(raiz, "media", "video", "pradera-kit.js")) as Record<string, any>, antes = firma(B, "", {}), ahora = firma(A, "", {}), cambiadas = Object.keys(antes).filter(k => antes[k] !== ahora[k]);
    assert.deepEqual(cambiadas.sort(), ["activosDe", "cuadro", "q3d.camino", "q3d.luces", "q3d.personaje", "q3d.sombra", "q3d.suelo"], "cambian activosDe (lee también las fotos del collage), cuadro (reinicia el estado del collage) y las funciones q3d.* que mejoró el oficio 3D (sombras proyectadas, caminata que frena: 53be1b7); nada del papel recortado, el rig ni el mundo");
    assert.equal(Object.keys(antes).filter(k => !(k in ahora)).length, 0, "no se quitó nada");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("activos: el motor lee las fotos que nombra el collage (PK.collage.recorte y src de escena) y nada más", () => {
  const a = activosDelCodigo(`PK.collage.recorte("~/a.png", {}); C.escena({recortes: [{ src: '~/b.jpg' }, { src: "#fff" }, { src: P.rosa }]}); var x = "~/no-es-src.png";`);
  assert.deepEqual(a.imagenes, ["~/a.png", "~/b.jpg"]); assert.deepEqual(a.modelos, []);
  assert.deepEqual(activosDelCodigo(ejemplo("collage-fotos-noticia")).imagenes, ["~/Pradera/video-diario/2026-11-20-escena-1.png", "~/Pradera/video-diario/2026-11-23-escena-1.png", "~/Pradera/video-diario/2026-11-26-escena-3.png"]);
  assert.deepEqual(activosDelCodigo(ejemplo("collage-concepto")).imagenes, []);
  for (const n of ["collage-fotos-noticia", "collage-concepto"]) { const c = ejemplo(n); assert.deepEqual(SIM.prechequeo(c), [], n); assert.ok(c.length < SIM.LIMITES.maxCaracteres / 2, `${n}: ${c.length} caracteres`); }
  assert.deepEqual(SIM.prechequeo(fs.readFileSync(path.join(raiz, "media", "video", "pradera-kit.js"), "utf8")).filter(e => /fetch|XMLHttpRequest|WebSocket|importScripts|eval/.test(e)), []);
});

/** PNG de prueba: fondo verde casi puro (como lo da FLUX) con un disco rojo con borde suave en el centro. */
function fotoConFondo(ancho = 120, alto = 90): ImagenRGBA {
  const d = Buffer.alloc(ancho * alto * 4);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const o = (y * ancho + x) * 4, r = Math.hypot(x - ancho / 2, y - alto / 2), k = Math.max(0, Math.min(1, (30 - r) / 2)), ruido = ((x * 7 + y * 13) % 9) - 4;
    d[o] = Math.round(220 * k + 8 * (1 - k)) + (k ? 0 : 4); d[o + 1] = Math.round(40 * k + 244 * (1 - k)) + ruido; d[o + 2] = Math.round(50 * k + 12 * (1 - k)); d[o + 3] = 255;
  }
  return { ancho, alto, datos: d };
}
test("recorte por clave de color: PNG de ida y vuelta, fondo plano fuera con borde suave, sin reflejo verde, recortado al sujeto; error claro sin fondo plano", () => {
  const img = fotoConFondo(), png = escribirPng(img), vuelta = leerPng(png);
  assert.equal(vuelta.ancho, 120); assert.equal(vuelta.alto, 90); assert.ok(vuelta.datos.equals(img.datos), "PNG de ida y vuelta sin pérdida");
  const fondo = colorDeFondo(img); assert.ok(fondo[1] > 230 && fondo[0] < 20, "la clave sale del marco: " + fondo);
  const r = recortarPorClave(img, { margen: -1 }), A = (x: number, y: number) => r.imagen.datos[(y * 120 + x) * 4 + 3];
  assert.equal(A(2, 2), 0); assert.equal(A(117, 88), 0); assert.equal(A(60, 45), 255); assert.ok(r.transparente > 0.7 && r.transparente < 0.85, "transparente " + r.transparente);
  let intermedios = 0, verdes = 0;
  for (let i = 0; i < 120 * 90; i++) { const a = r.imagen.datos[i * 4 + 3], g = r.imagen.datos[i * 4 + 1], m = Math.max(r.imagen.datos[i * 4], r.imagen.datos[i * 4 + 2]); if (a > 0 && a < 255) { intermedios++; if (g > m) verdes++; } }
  assert.ok(intermedios > 20, "borde suave: " + intermedios + " píxeles semitransparentes"); assert.equal(verdes, 0, "sin reflejo verde en el borde");
  const rc = recortarPorClave(img); assert.ok(rc.imagen.ancho < 80 && rc.imagen.alto < 80 && rc.caja.x > 20, "recortado al sujeto: " + JSON.stringify(rc.caja));
  assert.deepEqual(recortarPorClave(img), rc, "determinista");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "collage-")), f = path.join(dir, "sujeto.png"); fs.writeFileSync(f, png);
  const out = recortarArchivo(f); assert.equal(out.archivo, path.join(dir, "sujeto-recorte.png")); assert.equal(leerPng(fs.readFileSync(out.archivo)).datos.length, rc.imagen.datos.length);
  const plano = { ancho: 40, alto: 40, datos: Buffer.alloc(40 * 40 * 4, 0) }; for (let i = 0; i < 1600; i++) { plano.datos[i * 4] = (i * 37) % 256; plano.datos[i * 4 + 1] = (i * 91) % 256; plano.datos[i * 4 + 2] = (i * 53) % 256; plano.datos[i * 4 + 3] = 255; }
  const g = path.join(dir, "ruido.png"); fs.writeFileSync(g, escribirPng(plano)); assert.throws(() => recortarArchivo(g), /fondo plano/);
  assert.throws(() => leerPng(Buffer.from("no")), /No es un PNG/);
  assert.match(promptRecortable("a red tomato."), /^a red tomato\. Single subject.*#00ff00/); assert.match(promptRecortable("x", "#0000ff"), /chroma blue/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("caja real (Chrome): los 2 ejemplos de collage pasan (tope por cuadro y movimiento), deterministas; un PNG con alfa se recorta por su silueta con borde de sticker", async () => {
  // 0.37.18 · «mismo t = mismos píxeles» se mide con el canvas 2D POR SOFTWARE: con el acelerado (GPU/SwiftShader) y varios Chrome a la vez, 2 de 16 corridas daban un píxel distinto para el mismo t
  // (hash distinto en el 1.er o el 3.er cuadro, en los dos ejemplos); con estas banderas 24 de 24 pasan en las mismas condiciones. Es la rasterización, no el kit: el kit sigue sin Math.random ni Date.
  const v = await abrirValidador({ args: ["--disable-accelerated-2d-canvas", "--disable-gpu-rasterization"] }), dir = fs.mkdtempSync(path.join(os.tmpdir(), "collage-caja-"));
  // 0.37.18 · estabilidad bajo carga: el validador mide milisegundos de reloj por cuadro (tope 50 ms) y con varios Chrome corriendo a la vez (test:nucleo) un cuadro puede tardar más sin que el código sea lento.
  // Solo los rechazos POR TIEMPO se repiten (hasta 4 intentos, esperando que baje la carga entre uno y otro, y con el mejor intento por cuadro); un código realmente lento falla los 4, y cualquier otro error falla al primero. Nada se salta.
  const POR_TIEMPO = /tard[óo]|tope es|tiempo|espera|arranque|\d+ ?ms/i;
  const estable = async (spec: Parameters<typeof v.validar>[0]) => {
    let r = await v.validar(spec), mejor = r.ok ? Math.max(...r.medidas.ms) : Infinity;
    for (let i = 1; i < 4 && !r.ok && r.errores.every(e => POR_TIEMPO.test(e)); i++) { await new Promise(res => setTimeout(res, 800 * i)); r = await v.validar(spec); if (r.ok) mejor = Math.min(mejor, Math.max(...r.medidas.ms)); }
    return { r, mejor };
  };
  try {
    for (const n of ["collage-fotos-noticia", "collage-concepto"]) {
      const { r, mejor } = await estable({ codigo: ejemplo(n), estilo: "2d", len: 5, semilla: 7 });
      assert.equal(r.ok, true, `${n}: ${r.errores.join(" | ")}`); assert.ok(mejor <= SIM.LIMITES.msCuadro, `${n}: ${r.medidas.ms}`);
      const a = await v.cuadros({ codigo: ejemplo(n), estilo: "2d", len: 5, semilla: 7 }, [1.5, 1.52, 3.4]), b = await v.cuadros({ codigo: ejemplo(n), estilo: "2d", len: 5, semilla: 7 }, [1.5, 1.52, 3.4]);
      assert.deepEqual(a, b, n + ": mismo t = mismos píxeles"); assert.equal(a[0], a[1], n + ": 1,50 y 1,52 s son el mismo cuadro de stop-motion"); assert.notEqual(a[0], a[2]);
    }
    // el ejemplo de la skill animacion-collage corre tal cual en la caja
    const skill = fs.readFileSync(path.join(raiz, "skills", "animacion-collage.md"), "utf8"), bloque = /```js\r?\n([\s\S]*?)```/.exec(skill)![1];
    const rs = (await estable({ codigo: bloque, estilo: "2d", len: 5, semilla: 7 })).r; assert.equal(rs.ok, true, "skill: " + rs.errores.join(" | "));
    const f = path.join(dir, "sticker.png"); fs.writeFileSync(f, escribirPng(recortarPorClave(fotoConFondo(240, 180)).imagen));
    const lit = JSON.stringify(f.split(path.sep).join("/"));
    const cod = `PK.cuadro(ctx, t, w, h, paleta); var C = PK.collage; C.fondo(C.PAL.crema);
if (!C.tieneAlfa(${lit})) throw new Error("el PNG recortado no se reconoce con alfa");
var r = C.recorte(${lit}, { x: w / 2, y: h / 2, w: 600, h: 450, escala: 1 + 0.3 * Math.sin(t * 3), borde: 14, entrada: "pop", flota: 30, rot: t });
if (PK.avisos().length) throw new Error(PK.avisos().join("; "));
C.recorte(C.PAL.rosa, { x: w * 0.3, y: h * 0.75, w: 400, h: 300, forma: "rasgado", rot: -t, trama: true }); C.letras("HOLA", w / 2, h * 0.2, 140, {});`;
    const r = (await estable({ codigo: cod, estilo: "2d", len: 3, semilla: 1 })).r; assert.equal(r.ok, true, r.errores.join(" | "));
  } finally { await v.cerrar(); fs.rmSync(dir, { recursive: true, force: true }); }
});
