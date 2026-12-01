/**
 * Primera producción real de Pradera (2026-11-22, corrida-20261122-041315): arreglos medidos.
 *  - ENCUADRE: zona útil real (solo se descuentan subtítulo y texto), regla «composicion» (tercios, piezas cortadas contra el borde, gancho que se mueve),
 *    cortes de plano internos medidos por salto de cuadro.
 *  - ANIMADOR BARATO para el animatic: 1 intento, sin ojo, caja aflojada (sin movimiento-real estricto).
 *  - HOJA: los cortes medidos dentro de una escena animada cuentan como golpes y encuadres; «formatos» ya no exige encuadres de «historia» cuando el
 *    montaje no tiene escenas «historia»; las tarjetas no se relajan.
 * Sin navegador salvo el último test (la caja real mide un código con un corte de plano).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { catalogo, validarGuion, compilarGuion, type Guion } from "../src/runner/guion";
import { armarMetricas } from "../src/runner/hoja";
import { golpesDe } from "../src/runner/reglas";
import type { NivelDirector } from "../src/runner/director";
import {
  zonaUtilDeAspecto, zonasDeAspecto, pedidoDeSpec, promptUsuarioSimulacion, medirComposicion, reglaComposicion, animarEscena, abrirValidador, ANIMATIC_LAXO, COMPOSICION,
  EJEMPLO_PARTICULAS, EJEMPLO_PONG, type CuadroComposicion, type MedidaComposicion, type SpecSimulacion, type OpcionesValidar,
} from "../src/runner/simulacion";

const cat = catalogo();
const COLS = 54, ROWS = 96, W = 1080, H = 1920;
/** Cuadro sintético: celdas con dibujo dadas por una función (fila, columna) → bool; luminancia 200 en el dibujo, 20 en el fondo (+ `lum` extra). */
const cuadro = (t: number, f: (r: number, c: number) => boolean, extra = 0): CuadroComposicion => {
  let m = ""; const lum: number[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const on = f(r, c); m += on ? "1" : "0"; lum.push((on ? 200 : 20) + extra); }
  return { t, mascara: m, lum };
};
const secuencia = (dur: number, f: (t: number) => (r: number, c: number) => boolean) => Array.from({ length: Math.round(dur / COMPOSICION.dt) + 1 }, (_, i) => cuadro(Math.round(i * COMPOSICION.dt * 1000) / 1000, f(i * COMPOSICION.dt)));
const medir = (cs: CuadroComposicion[], excluir = [zonaUtilDeAspecto().texto, zonaUtilDeAspecto().subtitulos]) => medirComposicion(cs, { cols: COLS, rows: ROWS, w: W, h: H, excluir });

test("zona útil REAL: solo se descuentan el subtítulo (su franja verdadera) y el margen de arriba; antes el sujeto vivía en una banda de 573 px", () => {
  const z = zonaUtilDeAspecto("9:16", "generico"), viejo = zonasDeAspecto("9:16", "generico");
  assert.deepEqual([z.subtitulos.y, z.subtitulos.y + z.subtitulos.h], [1370, 1600], "la caja del subtítulo: centro en seguro.y + seguro.h − 95 (escenas/guion.html)");
  assert.equal(z.texto.y, 0); assert.ok(z.texto.h < 285, "sin capa de texto, arriba solo se reserva el margen que tapa la interfaz de la red");
  assert.equal(z.util.y, z.texto.h); assert.equal(z.util.y + z.util.h, z.subtitulos.y);
  assert.equal(viejo.subtitulos.y - (viejo.texto.y + viejo.texto.h), 573); assert.ok(z.util.h > 1000, `zona útil ${z.util.h} px`);
  const conTexto = zonaUtilDeAspecto("9:16", "generico", { conTexto: true });
  assert.deepEqual({ ...conTexto.texto, nombre: undefined }, { ...viejo.texto, nombre: undefined }, "con capa de texto se reserva su franja");
  for (const asp of ["16:9", "1:1", "4:5"]) { const x = zonaUtilDeAspecto(asp); assert.ok(x.util.h > 0 && x.subtitulos.y + x.subtitulos.h <= x.H, asp); }
});

test("el animador recibe la zona útil, la regla de composición, los cortes de plano internos y el gancho (y el modo borrador del animatic)", () => {
  const p = pedidoDeSpec({ escena: 1, sujetos: ["la palanca"], accion: "la palanca cae de golpe a remoto", zonaUtil: true, gancho: true, dur: 6, tecnica: "- «palanca» (kit) — objeto del kit", bloqueo: "PK.cuadro(ctx,t,w,h,paleta);" });
  assert.equal(p.util!.y, zonaUtilDeAspecto().util.y); assert.match(String(p.zonas!.texto.nombre), /margen de arriba/);
  const pr = promptUsuarioSimulacion(p);
  for (const re of [/COMPOSICIÓN \(regla medida «composicion»/, /ZONA ÚTIL para el sujeto[^\n]*y 273–1370/, /Tercios del cuadro \(y 0–640, 640–1280, 1280–1920\)/, /Nada CORTADO contra el borde/, /ES EL GANCHO/, /CORTES DE PLANO DENTRO DE TU CÓDIGO[^\n]*cada 2–3 s/, /TÉCNICA POR ELEMENTO[\s\S]*objeto del kit/, /BLOQUEO DEL ANIMATIC[\s\S]*PK\.cuadro/])
    assert.match(pr, re);
  assert.doesNotMatch(pr, /banda del medio/, "ya no se le pide vivir en la banda del medio");
  const borrador = promptUsuarioSimulacion({ ...p, borrador: true, gancho: false });
  assert.match(borrador, /BORRADOR \(animatic\)/); assert.doesNotMatch(borrador, /CORTES DE PLANO/);
  // sin zona útil (Director de video): como siempre
  assert.match(promptUsuarioSimulacion(pedidoDeSpec({ sujetos: "x", accion: "algo cae al suelo" })), /banda del medio/);
});

test("«composicion» (pura): todo en la banda del medio con la mitad de abajo vacía FALLA; repartido por tercios con suelo a sangre PASA", () => {
  const banda = medir(secuencia(4, t => (r, c) => r >= 34 && r < 60 && c > 8 + Math.round(t * 4) && c < 45));
  const v = reglaComposicion(banda);
  assert.ok(banda.tercios[1] > 0.6, JSON.stringify(banda.tercios)); assert.equal(v.ok, false); assert.match(v.detalle, /queda vacío/);
  const lleno = medir(secuencia(4, t => (r, c) => (r >= 18 && r < 26 && c > 20 && c < 34) || (r >= 30 && r < 62 && c > 10 + Math.round(t * 3) && c < 44) || r >= 82));
  const v2 = reglaComposicion(lleno);
  assert.equal(v2.ok, true, v2.detalle); assert.deepEqual(lleno.cortados, [], "el suelo a sangre cubre el borde entero: no es una pieza cortada");
});

test("«composicion» (pura): una pieza cortada contra el borde de forma persistente falla; cruzar el borde de paso no", () => {
  const base = (r: number, c: number) => (r >= 20 && r < 30 && c > 15 && c < 40) || (r >= 40 && r < 62 && c > 12 && c < 42) || r >= 82;
  const cortada = medir(secuencia(4, () => (r, c) => base(r, c) || (r >= 36 && r < 44 && c < 6)));
  assert.deepEqual(cortada.cortados.map(x => x.borde), ["izquierda"]); assert.match(reglaComposicion(cortada).detalle, /cortada contra el borde de izquierda/);
  const dePaso = medir(secuencia(4, t => (r, c) => base(r, c) || (t < 0.8 && r >= 36 && r < 44 && c < 6)));
  assert.deepEqual(dePaso.cortados, [], "entra de cuadro y sale: menos del 40 % de los cuadros");
});

test("cortes de plano medidos por salto de cuadro; el gancho que casi no se mueve falla", () => {
  // plano 1 (0-2,5 s): el sujeto se mueve poco a poco; plano 2: corte seco a un primer plano (otro encuadre)
  const cs = secuencia(5, t => (r, c) => (t < 2.5 ? r >= 20 && r < 60 && c > 4 + Math.round(t * 10) && c < 24 + Math.round(t * 10) : r >= 6 && r < 80 && c > 2 + Math.round((t - 2.5) * 10) && c < 30 + Math.round((t - 2.5) * 10)) || r >= 84);
  const m = medir(cs);
  assert.deepEqual(m.cortes, [2.5], JSON.stringify(m.cortes)); assert.ok(m.movimiento > 0.5);
  const quieto = medir(secuencia(3, t => (r, c) => (r >= 30 && r < 60 && c > 10 && c < 44) || (t > 2.2 && r < 20 && c < 10 + Math.round(t)) || r >= 84));
  const g = reglaComposicion(quieto, { gancho: true });
  assert.equal(g.ok, false); assert.match(g.detalle, /el gancho casi no se mueve/);
  assert.equal(reglaComposicion(quieto).fallas.some(f => /gancho/.test(f)), false, "fuera del gancho no se exige");
});

// ---------------------------------------------------------------- animarEscena: modo barato (animatic) y composición medida
const valOk = { ok: true, errores: [], medidas: { ms: [3], varianza: [], cambio: [], firmas: [], total: 0 } };
const medidaFalsa = (o: Partial<MedidaComposicion> = {}): MedidaComposicion => ({ cols: COLS, rows: ROWS, muestras: 40, tercios: [0.3, 0.4, 0.3], cortados: [], cortes: [2.5], movimiento: 0.9, movimientoInicio: 0.9, ...o });
test("animatic barato: 1 intento aunque la caja rechace, sin ojo aunque venga, caja aflojada; producción mide la composición del código entregado", async () => {
  const opciones: Array<OpcionesValidar | undefined> = [];
  let llamadas = 0;
  const modelo: NivelDirector[] = [{ nombre: "claude-sonnet-5-5", fijo: true, ia: async () => { llamadas++; return JSON.stringify({ codigo: EJEMPLO_PONG }); } }];
  const rechaza = { validar: async (_s: SpecSimulacion, o?: OpcionesValidar) => { opciones.push(o); return { ok: false, errores: ["no corre"], medidas: valOk.medidas }; }, hoja: async () => { throw new Error("no debía mirar"); } };
  const r = await animarEscena({ escena: 2, sujetos: "la carpeta", accion: "la carpeta se abre y lanza sus hojas", zonaUtil: true }, { modelo, validador: rechaza, ojo: { vueltas: 2 }, reintentos: 2, barato: true });
  assert.equal(r.ok, false); assert.equal(llamadas, 1, "un solo intento"); assert.deepEqual(opciones, [ANIMATIC_LAXO]); assert.equal(ANIMATIC_LAXO.movPares, 0);
  const acepta = { validar: async () => valOk, hoja: async () => { throw new Error("sin ojo en el animatic"); }, medir: async () => { throw new Error("el animatic no se mide"); } };
  const rb = await animarEscena({ sujetos: "la carpeta", accion: "la carpeta se abre y lanza sus hojas", zonaUtil: true }, { modelo, validador: acepta, ojo: { vueltas: 1 }, barato: true });
  assert.equal(rb.ok, true); assert.equal(rb.ojo, undefined); assert.equal(rb.composicion, undefined);
  // producción sin ojo: igual mide la composición (para la hoja final)
  const excluidas: unknown[] = [];
  const mide = { validar: async () => valOk, hoja: async () => { throw new Error("x"); }, medir: async (_s: SpecSimulacion, o?: { excluir?: unknown[] }) => { excluidas.push(o?.excluir); return medidaFalsa({ tercios: [0.02, 0.95, 0.03] }); } };
  const rp = await animarEscena({ escena: 1, sujetos: "la palanca", accion: "la palanca cae de golpe a remoto", zonaUtil: true, gancho: true, dur: 3 }, { modelo, validador: mide });
  assert.equal(rp.composicion!.ok, false); assert.match(rp.composicion!.detalle, /tercios 2 % \/ 95 % \/ 3 %/);
  assert.equal((excluidas[0] as unknown[]).length, 2, "excluye las franjas de texto y subtítulo");
});

test("ojo: una corrección que rompe la composición no se acepta; la composición viaja en lo medido que ve el ojo", async () => {
  const resp = [JSON.stringify({ codigo: EJEMPLO_PARTICULAS }), JSON.stringify({ vi: "bien", cambios: "más grande", codigo: EJEMPLO_PONG })], prompts: string[] = [];
  const modelo: NivelDirector[] = [{ nombre: "m", fijo: true, ia: async (_s, p) => { prompts.push(p); return resp.shift()!; } }];
  const hoja = async () => ({ png: "data:image/png;base64,iVBORw0KGgo=", ancho: 10, alto: 10, medidas: [0.05, 0.05, 0.05].map((mov, i) => ({ t: i, mov, zonas: [0.01, 0.01] })) });
  const validador = { validar: async () => valOk, hoja, medir: async (s: SpecSimulacion) => (s.codigo === EJEMPLO_PONG ? medidaFalsa({ cortados: [{ borde: "izquierda", cuadros: 0.9 }] }) : medidaFalsa()) };
  const r = await animarEscena({ sujetos: "la lupa", accion: "la lupa barre las hojas y enciende dos fragmentos", zonaUtil: true, dur: 5 }, { modelo, validador, ojo: { vueltas: 1 } });
  assert.equal(r.codigo, EJEMPLO_PARTICULAS, "queda el código que componía bien"); assert.match(r.ojo!.notas.join(" "), /rompe la composición/);
  assert.match(prompts[1], /Composición \(regla «composicion»\): PASA/); assert.equal(r.composicion!.ok, true);
});

// ---------------------------------------------------------------- hoja final: golpes, formatos y composición para escenas animadas por código
const sim = (dur: number, medida?: Record<string, unknown>, idea = "una idea animada distinta") => ({ formato: "simulacion", dur, voz: "una línea de voz corta", planos: false, datos: { idea: `${idea} ${dur}`, codigo: EJEMPLO_PONG, ...(medida ? { medida } : {}) } });
const guion = (escenas: unknown[], historia = false): Guion => ({ version: 1, aspecto: "9:16", estilo: "neon", red: "generico", fps: 30, escenas, subtitulos: { modo: "frase" }, audio: { musica: false, sfx: "off" }, ...(historia ? { historia: { personajes: [], escenarios: [] } } : {}) } as unknown as Guion);
const pag = (reales: number[]) => ({ quieto: { pct: 5, pares: 36, intervalo: 0.2, cambioMedio: 0.1 }, escenas: [], movimiento: { escenas: reales.map((real, i) => ({ escena: i + 1, formato: "simulacion", dur: 5, pares: 10, activos: real * 10, real, residual: 0, bruto: 0 })), soloCamara: [], pctTiempo: 0, ok: true } });
const MED = (o: Record<string, unknown> = {}) => ({ fuente: "caja", cortes: [2.4], tercios: [0.3, 0.4, 0.3], cortados: [], movimientoInicio: 0.9, ok: true, detalle: "tercios 30 % / 40 % / 30 %", ...o });
test("hoja: los cortes MEDIDOS dentro de una escena animada son sus golpes; sin medida (o declarados por un modelo) no cuentan; tarjetas sin cambio", () => {
  const g = guion([sim(3, MED({ cortes: [] }), "a"), sim(6, MED({ cortes: [2.4, 4.6] }), "b"), sim(5, undefined, "c"), sim(5, { fuente: "modelo", cortes: [2.5] }, "d")]);
  const golpes = golpesDe(compilarGuion(g, { cat, vozSeg: [1, 1, 1, 1] })).map(x => [x.escena, x.dur]);
  assert.deepEqual(golpes, [[1, 3], [2, 2.4], [2, 2.2], [2, 1.4], [3, 5], [4, 5]]);
  const m = armarMetricas(g, pag([1, 1, 1, 1]) as never, { cat, vozSeg: [1, 1, 1, 1] });
  assert.equal(m.reglas.find(r => r.id === "golpes")!.ok, false, "dos escenas de 5 s sin cortes medidos siguen fuera de rango");
  const bien = guion([sim(3, MED({ cortes: [] }), "a"), sim(6, MED({ cortes: [2.4, 4.6] }), "b"), sim(5, MED({ cortes: [2.5] }), "c"), sim(5, MED({ cortes: [2.6] }), "d")]);
  assert.equal(armarMetricas(bien, pag([1, 1, 1, 1]) as never, { cat, vozSeg: [1, 1, 1, 1] }).reglas.find(r => r.id === "golpes")!.ok, true);
});

test("hoja: «formatos» sin escenas «historia» rige la variedad (aunque el guion arrastre la sección historia del animatic); «composicion» falla con piezas cortadas o gancho quieto", () => {
  const g = guion([sim(3, MED(), "a"), sim(5, MED(), "b"), sim(5, MED(), "c")], true);
  const m = armarMetricas(g, pag([0.9, 1, 1]) as never, { cat, vozSeg: [1, 1, 1] }), f = m.reglas.find(r => r.id === "formatos")!;
  assert.equal(f.ok, true, f.detalle); assert.doesNotMatch(f.detalle, /encuadres distintos en la historia/); assert.match(f.detalle, /plano\(s\) medidos/);
  assert.equal(m.reglas.find(r => r.id === "composicion")!.ok, true);
  const mal = armarMetricas(guion([sim(3, MED(), "a"), sim(5, MED({ ok: false, detalle: "bordes cortados izquierda" }), "b")], true), pag([0.3, 1]) as never, { cat, vozSeg: [1, 1] }), c = mal.reglas.find(r => r.id === "composicion")!;
  assert.equal(c.ok, false); assert.match(c.detalle, /gancho con movimiento real 30 %[\s\S]*escena 2: bordes cortados izquierda/);
  assert.equal(armarMetricas(guion([{ formato: "bloque", dur: 3, datos: { texto: "hola" } }, { formato: "bloque", dur: 3, datos: { texto: "chao" } }]), pag([]) as never, { cat }).reglas.some(r => r.id === "composicion"), false, "sin escenas animadas medidas no hay regla");
  const sinHist = guion([sim(3, MED(), "a"), sim(5, MED(), "b")]); assert.equal(validarGuion(sinHist, cat).ok, true, validarGuion(sinHist, cat).errores.join(" | "));
});

test("caja real: mide un código con un corte de plano a los 2,5 s y el reparto por tercios", async () => {
  const v = await abrirValidador();
  try {
    const codigo = `var plano = t < 2.5 ? 0 : 1; var k = plano ? 2.2 : 1; ctx.save(); ctx.translate(w / 2, h * 0.45); ctx.scale(k, k); ctx.fillStyle = paleta.acento;
ctx.fillRect(-180 + 60 * Math.sin(t * 3), -180, 360, 360); ctx.restore(); ctx.fillStyle = paleta.tenue; ctx.fillRect(0, h * 0.86, w, h * 0.14);`;
    const z = zonaUtilDeAspecto(), m = await v.medir!({ codigo, semilla: 7, len: 5, w: W, h: H }, { excluir: [z.texto, z.subtitulos] });
    assert.ok(m.cortes.some(t => Math.abs(t - 2.5) <= 0.11), JSON.stringify(m.cortes)); assert.ok(m.muestras >= 50);
    assert.ok(m.tercios[2] > 0.1, `el suelo a sangre cuenta abajo ${JSON.stringify(m.tercios)}`); assert.deepEqual(m.cortados, []);
  } finally { await v.cerrar(); }
});
