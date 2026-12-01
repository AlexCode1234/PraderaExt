import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { catalogo, validarGuion, compilarGuion, docGuionVideo } from "../src/runner/guion";
import { PD, CAMARAS, CAMARAS_NUEVAS, ENCUADRES, DOC_CAMARAS } from "../src/runner/direccion";
import { probeGuiones, renderVideoDetailed, findBrowser } from "../src/runner/video";
import { hojaDeContacto } from "../src/runner/hoja";

/**
 * Cámaras nuevas del video (paralaje, foco, empuje-dato, dolly-zoom, paneo-inercia, seguimiento, temblor-mano) y encuadre por escena:
 * validación, transformación por cuadro (inicio, medio, fin), determinismo por semilla y render real corto con la hoja de contacto sin texto cortado.
 */
const cat = catalogo(path.resolve("media/video"));
const fx = (n: number) => Math.round(n * 1000) / 1000;
const ctx = { W: 1080, H: 1920, foco: { x: 300, y: 700, w: 480, h: 200 }, ruta: [{ u: 0.1, x: 200, y: 800 }, { u: 0.5, x: 500, y: 800 }, { u: 0.96, x: 540, y: 800 }], seguro: { x: 90, y: 200, w: 900, h: 1300 } };
const cam = (c: string, u: number, extra: Record<string, unknown> = {}, sem = 7, c2: Record<string, unknown> = ctx) => PD.camaraEscena({ camara: c, ...extra }, u, u * 4, sem, c2 as never);

test("las listas del código y de la página coinciden, y el catálogo del Director describe cada movimiento nuevo en una línea", () => {
  assert.deepEqual([...CAMARAS], PD.CAMARAS);
  assert.deepEqual([...CAMARAS_NUEVAS], PD.CAMARAS_NUEVAS);
  assert.deepEqual([...ENCUADRES], PD.ENCUADRES);
  assert.equal(CAMARAS.length, 1 + 8 + 7);        // ninguna + 8 planos + 7 nuevos
  const doc = docGuionVideo(cat);
  for (const c of CAMARAS_NUEVAS) { assert.ok(doc.includes(DOC_CAMARAS[c]), "falta la línea de " + c); assert.ok(DOC_CAMARAS[c].length > 40 && DOC_CAMARAS[c].length < 190, c); }
  assert.ok(/encuadre/.test(doc) && /general\|medio\|detalle/.test(doc));
  const skill = fs.readFileSync("skills/direccion-camara-montaje.md", "utf8");
  for (const c of [...CAMARAS_NUEVAS, ...ENCUADRES]) assert.ok(skill.includes("`" + c + "`"), "la skill no explica " + c);
});

test("validación: acepta los movimientos nuevos y los tres encuadres, rechaza lo desconocido con mensaje en español, y lo compila en la escena", () => {
  for (const c of CAMARAS_NUEVAS) {
    const r = validarGuion({ estilo: "neon", aspecto: "9:16", escenas: [{ formato: "bloque", datos: { texto: "Hola" }, dur: 3, camara: c, encuadre: "detalle" }] }, cat);
    assert.deepEqual(r.errores, [], c);
    const e = compilarGuion(r.guion!, { cat }).escenas[0];
    assert.equal(e.camara, c); assert.equal(e.encuadre, "detalle");
  }
  const mal = validarGuion({ estilo: "neon", aspecto: "9:16", escenas: [{ formato: "bloque", datos: { texto: "Hola" }, camara: "vuelo", encuadre: "panorama" }] }, cat);
  assert.ok(mal.errores.some(e => /la cámara debe ser una de: .*temblor-mano/.test(e)));
  assert.ok(mal.errores.some(e => /el encuadre debe ser uno de: general, medio, detalle \(llegó «panorama»\)/.test(e)));
  const sin = compilarGuion(validarGuion({ estilo: "neon", aspecto: "9:16", escenas: [{ formato: "bloque", datos: { texto: "Hola" }, dur: 3 }] }, cat).guion!, { cat }).escenas[0];
  assert.equal(sin.encuadre, undefined);
});

test("paralaje: tres capas a distinta velocidad (frente > contenido > fondo), en sentido contrario entre inicio y fin, y quietas en el medio", () => {
  const a = cam("paralaje", 0), m = cam("paralaje", 0.5), z = cam("paralaje", 1);
  assert.ok(Math.abs(a.frente.x) > Math.abs(a.medio.x) && Math.abs(a.medio.x) > Math.abs(a.fondo.x) && Math.abs(a.fondo.x) > 0);
  assert.ok(a.medio.x * z.medio.x < 0 && a.fondo.x * z.fondo.x < 0 && a.frente.x * z.frente.x < 0);
  assert.ok(m.medio.x === 0 && m.fondo.x === 0);
  assert.ok(Math.abs(a.medio.x * 1080) < 40 && Math.abs(a.frente.x * 1080) < 70);          // amplitud sensata: decenas de píxeles en 1080
  for (const c of [a, m, z]) assert.ok(c.fondo.z >= 1.03 && c.medio.z >= 1.03);        // sobra de fondo: no se ve el borde
  assert.ok(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(s => Math.sign(cam("paralaje", 0, {}, s).medio.x))).size === 2);        // la semilla elige el lado
});

test("foco: el desenfoque pasa del contenido al fondo (0→10 px en el fondo, 5→0 px en el contenido en la primera mitad)", () => {
  const a = cam("foco", 0), m = cam("foco", 0.5), z = cam("foco", 1);
  assert.deepEqual([a.blur.fondo, a.blur.medio], [0, 5]);
  assert.deepEqual([m.blur.fondo, m.blur.medio], [5, 0]);
  assert.deepEqual([z.blur.fondo, z.blur.medio], [10, 0]);
  assert.ok(z.fondo.z >= 1.06 && cam("foco", 1, {}, 7, { ...ctx, W: 1920, H: 1080 }).blur.fondo === 10);        // el desenfoque es del lado corto: igual en 16:9 y 9:16
});

test("empuje-dato: acercamiento que se acelera hacia el dato (usa su caja; sin ella, el centro óptico)", () => {
  const z0 = cam("empuje-dato", 0).medio, z5 = cam("empuje-dato", 0.5).medio, z1 = cam("empuje-dato", 1).medio;
  assert.equal(z0.z, 1); assert.ok(z5.z > 1 && z1.z > z5.z);
  assert.ok(z1.z - z5.z > 2 * (z5.z - z0.z), "debe acelerar");
  assert.ok(z1.z >= 1.2 && z1.z <= 1.3);
  const izq = cam("empuje-dato", 1, {}, 7, { ...ctx, foco: { x: 100, y: 800, w: 200, h: 100 } }).medio, der = cam("empuje-dato", 1, {}, 7, { ...ctx, foco: { x: 700, y: 800, w: 200, h: 100 } }).medio;
  assert.ok(izq.x > 0 && der.x < 0, "el dato se corre hacia el centro: " + izq.x + " / " + der.x);
  const optico = cam("empuje-dato", 1, {}, 7, { W: 1080, H: 1920 }).medio;        // sin caja: centro óptico (0,45 del alto) → solo sube el contenido, no se desvía a los lados
  assert.ok(optico.x === 0); assert.ok(optico.y > 0 && optico.y < 0.05);
});

test("dolly-zoom: el fondo crece y el contenido se aleja (sentido contrario), y termina en escala normal", () => {
  const a = cam("dolly-zoom", 0), m = cam("dolly-zoom", 0.5), z = cam("dolly-zoom", 1);
  assert.ok(a.fondo.z < m.fondo.z && m.fondo.z < z.fondo.z && a.medio.z > m.medio.z && m.medio.z > z.medio.z);
  assert.equal(fx(z.medio.z), 1); assert.equal(a.fondo.z, 1); assert.ok(fx(z.fondo.z) >= 1.18 && fx(z.fondo.z) <= 1.22);
});

test("paneo-inercia: arranca y frena suave, pasa un 5 % del recorrido y vuelve; mismo recorrido en 16:9 y en 9:16", () => {
  assert.equal(PD.inerciaCurva(0), 0); assert.equal(PD.inerciaCurva(1), 1);
  assert.ok(PD.inerciaCurva(0.02) < 0.01 && PD.inerciaCurva(0.78) > 1.04 && PD.inerciaCurva(0.78) <= 1.0501);
  assert.ok(PD.inerciaCurva(0.5) < PD.inerciaCurva(0.78) && PD.inerciaCurva(0.9) < PD.inerciaCurva(0.78) && PD.inerciaCurva(0.9) > 1);
  const v = cam("paneo-inercia", 0), f = cam("paneo-inercia", 1), h = cam("paneo-inercia", 1, {}, 7, { ...ctx, W: 1920, H: 1080, seguro: { x: 160, y: 100, w: 1600, h: 880 } });
  assert.ok(v.medio.x * f.medio.x < 0 && Math.abs(Math.abs(v.medio.x) - Math.abs(f.medio.x)) < 1e-9);
  assert.ok(Math.abs(Math.abs(f.medio.x * 1080) - Math.abs(h.medio.x * 1920)) < 0.01, "mismos píxeles en 9:16 y 16:9");
  const pico = cam("paneo-inercia", 0.78).medio.x, fin = f.medio.x;
  assert.ok(Math.abs(pico) > Math.abs(fin), "overshoot");
});

test("seguimiento: acompaña al elemento que se desplaza y termina centrado; sin elemento en movimiento hace un deslizamiento suave", () => {
  const a = cam("seguimiento", 0).medio, m = cam("seguimiento", 0.5).medio, z = cam("seguimiento", 1).medio;
  assert.ok(a.x > m.x && m.x > z.x && z.x === 0, JSON.stringify([a.x, m.x, z.x]));        // el elemento va hacia la derecha: la cámara empieza adelantada y acaba sobre él
  assert.ok(Math.abs(a.x * 1080) <= 0.06 * 1080 + 1e-9);
  const quieto = { ...ctx, ruta: null }, q0 = cam("seguimiento", 0, {}, 7, quieto).medio, q1 = cam("seguimiento", 1, {}, 7, quieto).medio;
  assert.ok(q0.x * q1.x < 0, "sin ruta: desliza de un lado al otro"); assert.deepEqual(cam("seguimiento", 0.3, {}, 7, quieto), cam("seguimiento", 0.3, {}, 7, quieto));
});

test("temblor-mano: sutil (≤ 6 px y ≤ 0,1°), suave entre cuadros, determinista por semilla y distinto con otra semilla", () => {
  let max = 0, maxPaso = 0, prev: { x: number; y: number } | null = null;
  for (let i = 0; i < 300; i++) {
    const tl = i / 30, c = PD.camaraEscena({ camara: "temblor-mano" }, tl / 10, tl, 7, ctx as never).medio;
    max = Math.max(max, Math.abs(c.x * 1080), Math.abs(c.y * 1920));
    assert.ok(Math.abs(c.rot) <= 0.0012 + 1e-9 && c.z >= 1.019 && c.z <= 1.031);
    if (prev) maxPaso = Math.max(maxPaso, Math.abs(c.x - prev.x) * 1080, Math.abs(c.y - prev.y) * 1080); prev = c;
  }
  assert.ok(max > 0.5 && max <= 6, "amplitud " + max); assert.ok(maxPaso < 1.5, "salto entre cuadros " + maxPaso);
  const a = PD.camaraEscena({ camara: "temblor-mano" }, 0.3, 1.2, 7, ctx as never), b = PD.camaraEscena({ camara: "temblor-mano" }, 0.3, 1.2, 7, ctx as never), o = PD.camaraEscena({ camara: "temblor-mano" }, 0.3, 1.2, 8, ctx as never);
  assert.deepEqual(a, b); assert.notDeepEqual(a.medio, o.medio);
});

test("encuadre: general no cambia nada, medio y detalle recortan hacia el elemento destacado y componen con el movimiento", () => {
  const base = cam("ninguna", 0.5, {}, 7, { ...ctx, seguro: undefined }).medio, g = cam("ninguna", 0.5, { encuadre: "general" }, 7, { ...ctx, seguro: undefined }).medio;
  assert.deepEqual(base, g); assert.deepEqual(base, { z: 1, x: 0, y: 0, rot: 0 });
  const med = cam("ninguna", 0.5, { encuadre: "medio" }, 7, { ...ctx, seguro: undefined }).medio, det = cam("ninguna", 0.5, { encuadre: "detalle" }, 7, { ...ctx, seguro: undefined }).medio;
  assert.equal(med.z, 1.07); assert.equal(det.z, 1.15);
  const foco = ctx.foco, px = foco.x + foco.w / 2, py = foco.y + foco.h / 2;       // el elemento destacado no se mueve de su sitio al recortar
  assert.ok(Math.abs(540 + det.z * (px - 540) + det.x * 1080 - px) < 1e-6 && Math.abs(960 + det.z * (py - 960) + det.y * 1920 - py) < 1e-6);
  const comp = cam("acercar", 1, { encuadre: "detalle" }, 7, { ...ctx, seguro: undefined });
  assert.equal(comp.medio.z, 1.15 * 1);        // acercar no es un movimiento con capas: el encuadre se compone solo sobre la cámara nueva
  const dz = cam("dolly-zoom", 1, { encuadre: "detalle" }, 7, { ...ctx, seguro: undefined }).medio;
  assert.equal(fx(dz.z), 1.15);
});

test("limitarATexto: el texto transformado nunca sale de la zona segura (zoom y desplazamiento se limitan al borde)", () => {
  const seguro = { x: 90, y: 200, w: 900, h: 1300 }, ancho = { x0: 95, y0: 700, x1: 985, y1: 900 };        // texto casi tan ancho como la zona segura
  for (const c of CAMARAS_NUEVAS) for (const enc of ["general", "detalle"]) for (let i = 0; i <= 10; i++) {
    const r = PD.camaraEscena({ camara: c, encuadre: enc }, i / 10, i * 0.4, 3, { W: 1080, H: 1920, foco: { x: 95, y: 700, w: 890, h: 200 }, ruta: ctx.ruta, caja: ancho, seguro } as never).medio;
    const x0 = 540 + r.z * (ancho.x0 - 540) + r.x * 1080, x1 = 540 + r.z * (ancho.x1 - 540) + r.x * 1080, k = PD.ZOOM_SEGURO;
    assert.ok(x0 >= 540 + (seguro.x - 540) * k - 6 && x1 <= 540 + (seguro.x + seguro.w - 540) * k + 6, `${c}/${enc}/${i}: ${x0}..${x1}`);
  }
  const nada = PD.limitarATexto({ z: 1.3, x: 0.2, y: 0, rot: 0 }, null, seguro, 1080, 1920);
  assert.deepEqual(nada, { z: 1.3, x: 0.2, y: 0, rot: 0 });
});

// ---------------------------------------------------------------- dibujo real (Chrome/Edge)
const hayNavegador = !!findBrowser();
const P = (guion: unknown, times: number[], extra: Record<string, unknown> = {}) => ({ guion, times, width: 360, height: 640, ...extra }) as never;
const textoLargo = "Tres ideas para que tu video se vea distinto en cada escena de verdad";
const escenaCon = (camara: string | undefined, encuadre?: string) => ({ formato: "bloque", dur: 2, datos: { texto: textoLargo }, ...(camara ? { camara } : {}), ...(encuadre ? { encuadre } : {}) });
const guionDe = (escenas: unknown[], aspecto = "9:16") => ({ estilo: "suizo", aspecto, direccion: { paleta: { fondo: "#172d2b", texto: "#fff5e6", acento: "#ffbd70", acento2: "#91cdb5" }, fondo: { tipo: "patron", patron: "puntos" } }, escenas });

test("dibujo real: cada movimiento nuevo se mueve, es igual cuadro a cuadro entre dos corridas y el texto de la escena no sale de la zona segura (9:16 y 16:9)", { skip: !hayNavegador, timeout: 240000 }, async () => {
  const t = [0.3, 1.0, 1.9];
  const items = [...CAMARAS_NUEVAS.map(c => P(guionDe([escenaCon(c)]), t, { analisis: true })), ...CAMARAS_NUEVAS.map(c => P(guionDe([escenaCon(c, "detalle")], "16:9"), t, { analisis: true, width: 640, height: 360 })),
    P(guionDe([escenaCon(CAMARAS_NUEVAS[0])]), t)];
  const r = await probeGuiones(items);
  const n = CAMARAS_NUEVAS.length;
  r.results.forEach((x, i) => assert.ok(x.ok, `${i}: ${x.error}`));
  for (let i = 0; i < 2 * n; i++) {
    const c = CAMARAS_NUEVAS[i % n], x = r.results[i], hashes = new Set(x.frames.map(f => f.hash));
    assert.ok(hashes.size >= 2, `${c}: el cuadro no cambia entre 0,3 s y 1,9 s`);
    for (const e of x.analisis!.escenas) { assert.deepEqual(e.texto.cortado, [], `${c} cortado`); assert.deepEqual(e.texto.fuera, [], `${c} fuera de la zona segura`); }
  }
  const otra = await probeGuiones([P(guionDe([escenaCon(CAMARAS_NUEVAS[0])]), t)]);
  assert.deepEqual(otra.results[0].frames.map(f => f.hash), r.results[2 * n].frames.map(f => f.hash), "mismos cuadros en dos corridas");
});

test("render real de 2 escenas (4 s) con paralaje y empuje-dato: la hoja de contacto no marca texto cortado ni fuera de la zona segura, y deja el MP4 y el JPG", { skip: !hayNavegador, timeout: 300000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-camara-"));
  try {
    const g = validarGuion(guionDe([{ formato: "cta", dur: 2, datos: { texto: "Triplica tus visitas hoy mismo", accion: "Descúbrelo" }, camara: "paralaje", encuadre: "medio" }, { formato: "cta", dur: 2, datos: { texto: "Cada semana, más clientes nuevos", accion: "Empieza ya" }, camara: "empuje-dato" }]), cat).guion!;
    const out = path.join(dir, "camaras.mp4"), v = await renderVideoDetailed({ scene: "guion", out, width: 360, height: 640, fps: 12, params: { guion: g } });
    assert.ok(fs.statSync(out).size > 2000 && v.seconds >= 3.4 && v.seconds <= 4.2, "segundos " + v.seconds);
    const hoja = path.join(dir, "hoja.jpg"), h = await hojaDeContacto(g, { archivo: hoja, bytes: v.bytes, n: 6, cols: 3, ancho: 160, cat });
    assert.ok(fs.statSync(hoja).size > 2000);
    assert.deepEqual(h.metricas.texto.cortado, []); assert.deepEqual(h.metricas.texto.fueraZonaSegura, []);
    assert.ok(h.metricas.quieto.pct < 40, "video quieto " + h.metricas.quieto.pct);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("foco: el fondo sale realmente desenfocado al final (el cuadro pesa menos en PNG que el mismo con «acercar») y al inicio el contenido es el borroso", { skip: !hayNavegador, timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-foco-"));
  try {
    const mk = (camara: string) => ({ ...guionDe([{ formato: "bloque", dur: 3, datos: { texto: "Mira lo importante" }, camara }]), direccion: { paleta: { fondo: "#172d2b", texto: "#fff5e6", acento: "#ffbd70", acento2: "#91cdb5" }, fondo: { tipo: "patron", patron: "rejilla", escala: 0.6 } } });
    const th = (base: string) => ({ width: 360, height: 640, type: "image/png" as const, dir, base });
    const r = await probeGuiones([P(mk("foco"), [2.8], { thumb: th("foco") }), P(mk("acercar"), [2.8], { thumb: th("acercar") }), P(mk("foco"), [0.45], { thumb: th("foco0") }), P(mk("acercar"), [0.45], { thumb: th("acercar0") })]);
    const b = r.results.map(x => x.frames[0].thumbBytes!);
    assert.ok(b[0] < b[1] * 0.97, `fondo desenfocado al final: ${b[0]} vs ${b[1]} bytes`);
    assert.ok(b[2] !== b[3], "al inicio el contenido va desenfocado y distinto del plano normal");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
