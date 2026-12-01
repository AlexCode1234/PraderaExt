import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as vm from "node:vm";
import { catalogo, validarGuion } from "../src/runner/guion";
import { probeGuiones, findBrowser } from "../src/runner/video";

/**
 * Control «texto-cortado» (caso real 2026-11-25): el titular «500 MILLONES; VALORACIÓN: 3.500 MILLONES DE DÓLARES» salía por los bordes y el control decía «ningún texto cortado».
 * Causas: (1) la hoja medía UN solo instante por escena (al 78 %), (2) la cámara dejaba el texto llegar al borde (la zona segura agrandada pasa del cuadro), (3) el flujo de texto no bajaba
 * de su tamaño mínimo cuando una palabra no cabía. Criterio de racha (AN.cortes): permitido entrar/salir mientras se mueve (≤ 0,4 s) y durante transiciones; falla lo sostenido > 0,4 s o quieto.
 */
const media = path.resolve("media/video"), cat = catalogo(media), hayNavegador = !!findBrowser();
// el analizador es código de página; su parte pura (AN.cortes) no necesita DOM y se carga en un contexto vacío
const AN = (() => { const ctx: Record<string, unknown> = { PraderaVideo: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(media, "pradera-analisis.js"), "utf8"), ctx); const a = (ctx.PraderaVideo as { analisis: { cortes(m: unknown[], W: number, H: number, o?: unknown): string[] } }).analisis; return { cortes: (m: unknown[], w: number, h: number) => Array.from(a.cortes(m, w, h)) }; })();       // Array.from: el arreglo viene de otro contexto de vm
const W = 1920, H = 1080;
const R = (t: string, x: number, w = 400, y = 400) => ({ t, x, y, w, h: 80, a: 1 });
/** Un texto con su x en cada instante (paso 0,1 s); `trans` marca los índices dentro de una transición. */
const serie = (t: string, xs: number[], trans: number[] = []) => xs.map((x, i) => ({ t: Math.round(i * 10) / 100 + 0.05, trans: trans.includes(i), rects: [R(t, x)] }));

test("cortes: un texto que queda cortado por el borde, quieto o sostenido más de 0,4 s, FALLA (cuadro final de un empuje de cámara)", () => {
  const quieto = AN.cortes(serie("500 MILLONES", [100, 100, 1524, 1524, 1524, 1524, 100]), W, H);
  assert.equal(quieto.length, 1); assert.match(quieto[0], /500 MILLONES \(borde derecho, de 0\.3 a 0\.7 s\)/);
  const lento = AN.cortes(serie("VALORACIÓN", [1530, 1532, 1534, 1536, 1538, 1540, 1542]), W, H);       // se mueve 2 px por instante, 0,7 s cortado
  assert.equal(lento.length, 1); assert.match(lento[0], /borde derecho/);
  assert.equal(AN.cortes(serie("X", [900, 1524, 1524, 900]), W, H).length, 1);       // dos instantes quietos y cortados (0,2 s) ya es reposo
});

test("cortes: un paneo con texto ENTRANDO o saliendo del cuadro NO falla (movimiento rápido, menos de 0,4 s), ni el texto que sale en una transición", () => {
  assert.deepEqual(AN.cortes(serie("ENTRA", [-700, -300, 100, 500, 500, 500]), W, H), []);       // entra a 400 px por instante: cortado 2 instantes
  assert.deepEqual(AN.cortes(serie("SALE", [900, 1200, 1600, 2000, 2400]), W, H), []);
  assert.deepEqual(AN.cortes(serie("TRANSICION", [1524, 1700, 1900, 2100, 2300, 2500], [1, 2, 3, 4, 5]), W, H), []);       // cortado todo el tiempo, pero dentro de una transición
  assert.deepEqual(AN.cortes(serie("AFUERA", [2000, 2000, 2000, 2000, 2000, 2000, 2000]), W, H), []);       // entero fuera del cuadro: no se ve, no está «cortado»
  assert.equal(AN.cortes(serie("LENTO", [-300, -296, -292, -288, -284, -280, -276]), W, H).length, 1);       // el que entra despacio y se queda cortado más de 0,4 s sí falla
});

test("cortes: tolerancia en px (0,15 % del lado) y dos textos iguales se distinguen por su orden", () => {
  assert.deepEqual(AN.cortes(serie("JUSTO", [1520, 1520, 1520, 1520, 1520, 1520]), W, H), []);       // 0 px fuera
  assert.deepEqual(AN.cortes(serie("MARGEN", [1522, 1522, 1522, 1522, 1522, 1522]), W, H), []);      // 2 px fuera (< 2,9 px)
  const dos = serie("de", [100, 100, 100, 100, 100, 100]).map(m => ({ ...m, rects: [...m.rects, R("de", 1524)] }));
  assert.equal(AN.cortes(dos, W, H).length, 1);
});

const planDel25 = () => ({
  estilo: "antes-despues", aspecto: "16:9", direccion: { casa: "collage", fondo: { tipo: "patron" }, tipografia: { titular: "Instrument Serif", cuerpo: "Space Grotesk" }, paleta: { fondo: "#F5EFE6", texto: "#111111", acento: "#E85D0D", acento2: "#2F6F5E" }, luz: { velo: "abajo", vineta: 0.14 } },
  subtitulos: { modo: "palabra", estilo: "caja", palabras: 3 },
  escenas: [{ formato: "cta", dur: 12.47, camara: "empuje-dato", datos: { texto: "500 millones; valoración: 3.500 millones de dólares", accion: "Sigue la evidencia", donde: "Falta medir la mejora" }, voz: "La ronda fue de 500 millones de dólares y la valoración llegó a 3.500 millones." }],
});
const tiempos = Array.from({ length: 32 }, (_, i) => 0.3 + i * 0.38);
type Rr = Array<{ x: number; w: number; t: string; c?: number }>;

test("plan del 25 (escena final, empuje-dato en 16:9): el titular queda dentro del cuadro en TODA la escena y la hoja no lo marca", { skip: !hayNavegador, timeout: 120_000 }, async () => {
  const r = await probeGuiones([{ guion: planDel25(), times: tiempos, width: 960, height: 540, analisis: true } as never]);
  const x = r.results[0]; assert.ok(x.ok, x.error);
  for (const f of x.frames) for (const q of (f.rects as Rr).filter(q => !q.c)) assert.ok(q.x >= 0 && q.x + q.w <= 1920, `fuera del cuadro: x ${q.x} w ${q.w}`);
  assert.deepEqual(x.analisis!.escenas[0].texto.cortado, []);
});

test("el mismo plan con la cámara de antes (sin el tope al cuadro) SÍ se marca cortado: la medición por racha ve lo que el instante único no veía", { skip: !hayNavegador, timeout: 120_000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-tc-")), dir = path.join(tmp, "media", "video");
  try {
    fs.cpSync(media, dir, { recursive: true }); fs.cpSync(path.resolve("media/fonts"), path.join(tmp, "media", "fonts"), { recursive: true });
    const f = path.join(dir, "pradera-direccion.js"), src = fs.readFileSync(f, "utf8"), tope = "z0 = Math.max(z0, ex); z1 = Math.min(z1, W - ex); w0 = Math.max(w0, ey); w1 = Math.min(w1, H - ey);";
    assert.ok(src.includes(tope), "no encuentro el tope al cuadro"); fs.writeFileSync(f, src.replace(tope, ""));
    const r = await probeGuiones([{ guion: planDel25(), times: [], analisis: true } as never], { assetsDir: dir });
    assert.ok(r.results[0].ok, r.results[0].error);
    const cortado = r.results[0].analisis!.escenas[0].texto.cortado;
    assert.ok(cortado.length > 0 && cortado.every(c => /borde (izquierdo|derecho)/.test(c)), JSON.stringify(cortado));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("cámara plana (acercar) con un titular ancho: el zoom se limita para que el texto no salga del cuadro", { skip: !hayNavegador, timeout: 120_000 }, async () => {
  const g = planDel25(); (g.escenas[0] as Record<string, unknown>).camara = "acercar";
  const r = await probeGuiones([{ guion: g, times: tiempos, width: 960, height: 540, analisis: true } as never]);
  const x = r.results[0]; assert.ok(x.ok, x.error);
  for (const f of x.frames) for (const q of (f.rects as Rr).filter(q => !q.c)) assert.ok(q.x >= -1 && q.x + q.w <= 1921, `fuera del cuadro: x ${q.x} w ${q.w}`);
  assert.deepEqual(x.analisis!.escenas[0].texto.cortado, []);
});

test("fit: una palabra más ancha que la zona baja de tamaño por debajo del mínimo hasta caber (antes se quedaba en el mínimo y se salía)", { skip: !hayNavegador, timeout: 120_000 }, async () => {
  const g = { estilo: "antes-despues", aspecto: "9:16", escenas: [{ formato: "cta", dur: 4, datos: { texto: "ELECTROENCEFALOGRAFICAMENTE-INCONSTITUCIONALMENTE", accion: "Seguir", donde: "ejemplo" }, voz: "Una palabra larga." }] };
  assert.deepEqual(validarGuion(g, cat).errores, []);
  const r = await probeGuiones([{ guion: g, times: [0.3, 1.5, 3], width: 540, height: 960 } as never]);
  const x = r.results[0]; assert.ok(x.ok, x.error);
  for (const f of x.frames) { const rs = (f.rects as Rr).filter(q => /ELECTRO/.test(q.t)); assert.ok(rs.length > 0); for (const q of rs) assert.ok(q.x >= 0 && q.x + q.w <= 1080, `palabra fuera del cuadro: x ${q.x} w ${q.w}`); }
});
