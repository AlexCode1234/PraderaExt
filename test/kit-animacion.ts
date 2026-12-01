/**
 * Kit de animación PK (2026-11-22): lo que el animador usa dentro de la caja de la simulación.
 *  1. Sin navegador: contrato de la API (curvas, resortes, IK, física, visemas, activos que nombra el código), el rig «pradera.rig2d/1» (cada acción × cada
 *     personaje dibuja sin excepciones y en coordenadas finitas, determinista), la inyección en la fuente del Worker y los activos leídos del disco.
 *  2. Con el Chrome del motor: los 3 ejemplos (2D monitos, papel sobre foto, Quaternius 3D con texturas decodificadas SIN red) pasan la prueba de la caja,
 *     dentro del tope por cuadro y deterministas.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as path from "node:path";
import * as PK from "../media/video/pradera-kit.js";
import * as SIM from "../media/video/pradera-simulacion.js";
import { activosKit, activosDelCodigo, fuenteKit, modelosKit } from "../src/runner/kitAnimacion";
import { abrirValidador } from "../src/runner/simulacion";
import { parseSkill } from "../src/agent/skills";

const K = PK as unknown as Record<string, any>;
const raiz = process.cwd(), dirVideo = path.join(raiz, "media", "video");
const ejemplo = (n: string) => fs.readFileSync(path.join(raiz, "examples", "kit-animacion", n + ".js"), "utf8");

/** Lienzo falso: registra las llamadas (nombre + números redondeados) y acepta cualquier propiedad. */
function lienzo() {
  const log: string[] = [], props: Record<string, unknown> = {};
  const obj: Record<string, unknown> = {
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: (s: string) => ({ width: String(s).length * 10 }),
    createLinearGradient: () => ({ addColorStop() { /* nada */ } }), createPattern: () => null,
  };
  const ctx = new Proxy(obj, {
    get: (o, k: string) => k in o ? o[k] : k in props ? props[k] : (...a: unknown[]) => { log.push(k + "(" + a.map(x => typeof x === "number" ? (Number.isFinite(x) ? Math.round(x * 10) / 10 : "NaN") : typeof x).join(",") + ")"); },
    set: (_o, k: string, v) => { props[k] = v; return true; },
  });
  return { ctx, log };
}

test("celdas: la pose vigente sustituye la anterior y cada plano aísla su cámara", () => {
  const claves = [{ cuadro: 3, src: "cerrada.png" }, { cuadro: 12, src: "abierta.png", hasta: 18 }, { cuadro: 19, src: null }];
  assert.equal(K.exposicion(claves, 0, 30), null);
  assert.equal(K.exposicion(claves, 12 / 30, 30).src, "abierta.png");
  assert.equal(K.exposicion(claves, 18 / 30, 30), null);
  assert.equal(K.exposicion(claves, 19 / 30, 30).src, null);
  const { ctx, log } = lienzo();
  K.cuadro(ctx, 0, 1080, 1920);
  log.length = 0;
  K.multiplano({ x: 24, zoom: 1.5 }, [
    { profundidad: 0, dibuja: () => log.push("fondo") },
    { profundidad: 1, dibuja: () => log.push("personaje") },
    { visible: false, dibuja: () => log.push("oculto") },
  ]);
  assert.deepEqual(log, ["save()", "fondo", "restore()", "save()", "translate(564,960)", "scale(1.5,1.5)", "translate(-540,-960)", "personaje", "restore()"]);
});

test("API: curvas en sus bordes, resorte que llega a 1, IK de 2 huesos con los largos exactos, física con rebotes", () => {
  for (const k of ["o3", "io", "seno", "back", "estandar", "enfasis", "salida", "suave"]) { assert.ok(Math.abs(K.EZ[k](0)) < 1e-6, k + "(0)"); assert.ok(Math.abs(K.EZ[k](1) - 1) < 1e-3, k + "(1)"); }
  assert.equal(K.resorte(0), 0); assert.ok(Math.abs(K.resorte(3) - 1) < 1e-3);
  const r = K.ik2([0, 0], [10, 10], 10, 10, 1), d1 = Math.hypot(r.codo[0], r.codo[1]), d2 = Math.hypot(r.fin[0] - r.codo[0], r.fin[1] - r.codo[1]);
  assert.ok(Math.abs(d1 - 10) < 1e-6 && Math.abs(d2 - 10) < 1e-6); assert.ok(Math.hypot(r.fin[0] - 10, r.fin[1] - 10) < 1e-6); assert.equal(r.alcanza, true);
  const lejos = K.ik2([0, 0], [100, 0], 10, 10, 1); assert.equal(lejos.alcanza, false); assert.ok(lejos.fin[0] <= 20 && lejos.fin[0] > 19.9, "sin alcance estira el brazo hacia el objetivo");
  const c = K.fisica.caida(3, 0, 0, 1000, { rebote: 0.5 });
  assert.equal(c.y, 1000); assert.ok(c.golpes.length >= 2 && c.golpes.every((g: number, i: number, a: number[]) => !i || g > a[i - 1]), "rebotes en orden"); assert.equal(K.fisica.caida(-1, 0, 0, 1000).y, 0);
  assert.equal(K.bocaTexto("hola", 1 / 14 * 1.5, 14), "O"); assert.equal(K.bocaTexto("mamá", 0, 14), "M"); assert.equal(K.bocaTexto("a b", 1 / 14 * 1.2, 14), 0);
  assert.equal(K.version, "pradera.kit/1"); assert.equal(K.RIG, "pradera.rig2d/2"); assert.deepEqual(K.RIG_COMPAT, ["pradera.rig2d/1"]);
});

test("activos que nombra el código: modelos (con su biblioteca de clips) e imágenes; solo literales", () => {
  const a = activosDelCodigo(`PK.q3d.personaje(THREE, escena, "kaykit/caballero", {}); PK.imagen('~/x.png'); var n = "quaternius/" + y;`);
  assert.deepEqual(a.modelos, ["kaykit/animaciones-general", "kaykit/animaciones-movimiento", "kaykit/caballero"]); assert.deepEqual(a.imagenes, ["~/x.png"]);
  assert.deepEqual(activosDelCodigo(ejemplo("quaternius-camina")).modelos, ["quaternius/animaciones", "quaternius/animaciones2", "quaternius/hombre", "quaternius/mujer"]);
  const leidos = activosKit(ejemplo("quaternius-camina"), dirVideo);
  assert.deepEqual(Object.keys(leidos).sort(), ["quaternius/animaciones", "quaternius/animaciones2", "quaternius/hombre", "quaternius/mujer"]); assert.ok(Object.values(leidos).every(x => x.tipo === "glb" && x.b64.length > 1000));
  assert.throws(() => activosKit(`"quaternius/no-existe"`, dirVideo), /no trae el modelo «quaternius\/no-existe»/);
  assert.deepEqual(activosKit(`"kaykit/../../x"; "quaternius/a/b"`, dirVideo), {}, "una ruta con / o .. no calza con el patrón: no se lee nada");
  for (const m of ["quaternius/hombre", "quaternius/mujer", "kaykit/caballero", "kaykit/maga", "kaykit/picara"]) assert.ok(modelosKit(dirVideo).includes(m), "falta " + m);
  for (const f of ["quaternius", "kaykit"]) { assert.ok(fs.existsSync(path.join(raiz, "media", "models", f, "LICENSE-CC0.txt"))); assert.match(fs.readFileSync(path.join(raiz, "media", "models", f, "FUENTE.md"), "utf8"), /CC0/); }
});

test("rig pradera.rig2d/2: cada acción × cada personaje × cada vista (plano y papel) dibuja en coordenadas finitas y devuelve manos, cabeza y caja; mismo t = mismo dibujo", () => {
  const ids = Object.keys(K.PERSONAJES); assert.ok(ids.length >= 7, "7 diseños base");
  for (const v of ["monito-a", "monito-b", "monito-c", "monito-d"]) assert.ok(ids.includes(v), "la API v1 sigue: " + v);
  for (const id of ids) for (const ac of K.ACCIONES) for (const estilo of ["plano", "papel"]) for (const vista of ["frente", "3/4", "perfil"]) {
    const { ctx, log } = lienzo(); K.cuadro(ctx, 1.3, 1080, 1920, { acento: "#e85d4a" });
    const r = K.personaje(id, { estilo, vista }).en(500, 1500).tam(400).mira(-1).accion(ac, 0.7, { a: [200, 1200], objeto: [420, 1460], texto: "hola" }).dibujar();
    assert.ok(!log.some(l => l.includes("NaN")), `${id}/${ac}/${estilo}: coordenada NaN`);
    for (const p of [r.manoFrente, r.manoFondo, r.cabeza, ...r.pies]) assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]), `${id}/${ac}`);
    assert.ok(r.caja.w > 50 && r.caja.h > 200, `${id}/${ac}: caja ${JSON.stringify(r.caja)}`);
    assert.ok(r.pies.every((p: number[]) => p[1] <= 1500 + 1e-6), `${id}/${ac}/${vista}: un pie bajo el suelo`);
  }
  const dib = (t: number) => { const { ctx, log } = lienzo(); K.cuadro(ctx, t, 1080, 1920); K.personaje("monito-b").en(500, 1500).tam(400).accion("celebrar", t).dibujar(); return log.join(";"); };
  assert.equal(dib(1.1), dib(1.1)); assert.notEqual(dib(1.1), dib(1.2));
  // apuntar: la mano queda en la recta hombro → objetivo; tomar: después del agarre la mano vuelve al pecho y avisa «agarrado»
  { const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920); const r = K.personaje("monito-a").en(500, 1500).tam(400).accion("apuntar", 2, { a: [900, 1100] }).dibujar(); assert.ok(r.manoFrente[0] > 560 && r.manoFrente[1] < 1300, JSON.stringify(r.manoFrente)); }
  { const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920); const m = K.personaje("monito-a").en(500, 1500).tam(400); const a = m.accion("tomar", 0.3, { objeto: [600, 1480], tAgarre: 0.6 }).dibujar(), b = m.accion("tomar", 1.4, { objeto: [600, 1480], tAgarre: 0.6 }).dibujar(); assert.equal(a.agarrado, false); assert.equal(b.agarrado, true); }
  // camina: la fase sale de la distancia → el pie de apoyo queda plantado en el mundo (se mueve < 1 px en 1/30 s)
  for (const vista of ["3/4", "perfil"]) for (const t0 of [1.1, 2, 2.9]) {
    const pie = (t: number) => { const { ctx } = lienzo(); K.cuadro(ctx, t, 1080, 1920); return K.personaje("monito-a", { vista }).tam(400).camina(t, { de: [100, 1500], a: [900, 1500], t0: 0, t1: 4 }).dibujar().pies; };
    const a = pie(t0), b = pie(t0 + 1 / 30), plantado = [0, 1].some(i => Math.abs(a[i][0] - b[i][0]) < 1.5 && a[i][1] >= 1499);
    assert.ok(plantado, `${vista} t=${t0}: ningún pie plantado: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
  }
});

test("rig v2, construcción: alias y diseños a medida, vistas, formas de mano, cuerpos por forma básica (contornos curvos, sin lados largos)", () => {
  assert.equal(K.personaje("perro").id, "monito-f"); assert.equal(K.personaje("adulto").id, "monito-e"); assert.equal(K.personaje("no-existe").id, "monito-a");
  assert.deepEqual([...K.CUERPOS].sort(), ["alto", "caja", "frijol", "gota", "pera", "redondo"]);
  const usados = new Set(Object.values(K.PERSONAJES).map((d: any) => d.cuerpo)); assert.ok(usados.size >= 5, "los diseños usan al menos 5 formas de cuerpo");
  for (const id of Object.keys(K.PERSONAJES)) { const d = K.PERSONAJES[id]; for (const k of ["nombre", "especie", "cabeza", "torso", "ancho", "brazo", "pierna", "gBrazo", "gPierna", "pie", "ojos", "paleta"]) assert.ok(d[k] !== undefined, `${id}.${k}`); }
  const alto = (o: object) => { const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920); return K.personaje("monito-a", o).en(500, 1500).tam(400).accion("quieto", 0).dibujar().caja; };
  assert.ok(alto({ proporciones: { piernas: 1.5 } }).h > alto({}).h + 30, "proporciones: piernas más largas = más alto");
  const ancho = (v: string) => { const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920); return K.personaje("monito-d", { vista: v }).en(500, 1500).tam(400).accion("quieto", 0).dibujar().caja.w; };
  assert.notEqual(Math.round(ancho("frente")), Math.round(ancho("perfil")), "la vista cambia la silueta");
  const T = K.PERSONAJES["monito-a"], m = K.personaje("monito-a"), E = m._esq(m.P), tor = m._torso(E, m.P).P as number[][];
  const lados = tor.map((p, i) => Math.hypot(tor[(i + 1) % tor.length][0] - p[0], tor[(i + 1) % tor.length][1] - p[1])); assert.ok(Math.max(...lados) < T.torso * 0.35, "torso sin lados largos");
  const mg = K.rig.manguera([[0, 0], [5, 10], [0, 20]], 6, 4) as number[][]; assert.ok(mg.length > 20 && mg.every(p => Number.isFinite(p[0])), "manguera");
  const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920); for (const f of ["relajada", "palma", "puno", "apunta"]) assert.ok(K.personaje("monito-c").manos(f, "ambas").dibujar().caja.w > 0);
});

test("rig v2, principios: anticipación, aplastar y estirar, contrapposto, parpadeo, follow-through, vuelo al correr", () => {
  const pose = (ac: string, t: number, o: object = {}, id = "monito-a") => K.personaje(id).en(500, 1500).tam(400).accion(ac, t, o).P;
  const ag = pose("saltar", 0.42), sube = pose("saltar", 0.56), aire = pose("saltar", 0.82), fin = pose("saltar", 1.8);
  assert.ok(ag.dy > 0 && ag.sq < 0.97, `agache ${ag.dy} ${ag.sq}`); assert.ok(sube.sq > 1.02, `estira ${sube.sq}`); assert.ok(aire.dy < -8, `aire ${aire.dy}`); assert.ok(Math.abs(fin.dy) < 2.5, `vuelve ${fin.dy}`);
  const ap = (t: number) => { const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920); return K.personaje("monito-a").en(500, 1500).tam(400).accion("apuntar", t, { a: [900, 1100] }).dibujar().manoFrente; };
  assert.ok(ap(0.11)[0] < ap(0)[0] + 1, "anticipa hacia atrás"); assert.ok(ap(0.5)[0] > ap(0.11)[0] + 40, "después va al objetivo");
  const q = pose("quieto", 1.2); assert.ok(q.cad * q.hom < 0, "cadera y hombros opuestos"); assert.notEqual(pose("quieto", 0.2).sq, pose("quieto", 1.0).sq);
  let cerrados = 0;
  for (let i = 0; i < 300; i++) { const l = lienzo(); K.cuadro(l.ctx, i / 30, 1080, 1920); K.personaje("monito-a").en(500, 1500).tam(400).accion("quieto", i / 30).dibujar(); if (!l.log.some(x => x.startsWith("arc("))) cerrados++; }
  assert.ok(cerrados > 0 && cerrados < 60, `cuadros con ojos cerrados: ${cerrados}/300`);
  const cola = (ac: string) => { const l = lienzo(); K.cuadro(l.ctx, 1, 1080, 1920); K.personaje("monito-b").en(500, 1500).tam(400).accion(ac, 0.5).dibujar(); return l.log.slice(0, 40).join(";"); };
  assert.notEqual(cola("quieto"), cola("celebrar"));
  let vuelo = false, siempre = true;
  for (let k = 0; k < 40; k++) { const r = pose("correr", 0, { fase: k / 40 }), c = pose("caminar", 0, { fase: k / 40 }); if (r.pieFr[1] < -0.3 && r.pieFo[1] < -0.3) vuelo = true; if (c.pieFr[1] < -0.05 && c.pieFo[1] < -0.05) siempre = false; }
  assert.ok(vuelo, "correr: vuelo"); assert.ok(siempre, "caminar: un pie apoyado");
});

test("movimiento real: tabla de mocap (CMU) embebida con fuente, clips chicos con licencia y curvas plausibles", () => {
  const M = K.MOCAP; assert.match(M.fuente, /CMU Graphics Lab/); assert.match(M.fuente, /mocap\.cs\.cmu\.edu/);
  for (const k of ["caminar", "correr", "saltar", "saludar", "sentarse", "empujar"]) assert.ok(M[k], "falta " + k);
  assert.ok(M.caminar.duracion > 0.9 && M.caminar.duracion < 1.4, "ciclo de caminar ≈ 1 s"); assert.ok(M.caminar.apoyo > 0.55 && M.caminar.apoyo < 0.7, "apoyo ≈ 60 %");
  assert.ok(M.correr.duracion < M.caminar.duracion && M.correr.apoyo < 0.45, "correr: más rápido y con vuelo"); assert.ok(M.correr.zancada > M.caminar.zancada);
  assert.ok(M.saltar.fases.agache < 0 && M.saltar.fases.cima > 0 && M.saltar.fases.aterriza > M.saltar.fases.cima, "salto: agache → cima → aterriza");
  assert.equal(M.caminar.pieFr.x.length, 24); assert.ok(M.sentarse.sentarse.lean.some((x: number) => x > 0.4), "al sentarse el torso contrapesa adelante");
  const dir = path.join(raiz, "media", "models", "mocap"), arch = fs.readdirSync(dir), total = arch.reduce((s2, f) => s2 + fs.statSync(path.join(dir, f)).size, 0);
  assert.ok(total < 50 * 1024 * 1024, "mocap < 50 MB"); assert.ok(arch.includes("FUENTE.md") && arch.includes("LICENCIA.txt"));
  assert.match(fs.readFileSync(path.join(dir, "LICENCIA.txt"), "utf8"), /free for all uses/i); assert.match(fs.readFileSync(path.join(raiz, ".vscodeignore"), "utf8"), /media\/models\/mocap/);
  const kit = fs.readFileSync(path.join(dirVideo, "pradera-kit.js"), "utf8"); assert.ok(kit.includes("/* <mocap:generado> */") && kit.includes("/* </mocap:generado> */"));
});

test("caja: la fuente del Worker trae el kit como `PK` (o PK undefined sin kit), carga activos por mensaje y no libera lo compartido del kit", () => {
  const kit = fuenteKit(dirVideo), con = SIM.fuenteWorker("PK.cuadro(ctx, t, w, h, paleta);", { kit }), sin = SIM.fuenteWorker("ctx.fillRect(0,0,9,9);");
  assert.ok(con.includes("var PK = (function () { var module, exports;") && con.includes("pradera.kit/1")); assert.match(sin, /var PK = undefined;/);
  assert.ok(con.indexOf("pradera.kit/1") < con.indexOf("['fetch','XMLHttpRequest'"), "el kit se carga antes de cerrar la red (pero sin usarla)");
  assert.match(con, /m\.tipo === 'activos'/); assert.match(SIM.fuenteWorker("x", { estilo: "3d", three: "", kit }), /userData\.pkCompartido\) return;/);
  assert.deepEqual(SIM.prechequeo(kit).filter(e => /fetch|XMLHttpRequest|WebSocket|importScripts|eval/.test(e)), [], "el kit no usa red ni eval");
  for (const n of ["monitos-mundo", "monitos-desfile", "papel-sobre-imagen", "quaternius-camina"]) { const c = ejemplo(n); assert.deepEqual(SIM.prechequeo(c), [], n); assert.ok(c.length < SIM.LIMITES.maxCaracteres / 2, `${n}: el kit deja el código corto (${c.length})`); }
  assert.match(fs.readFileSync(path.join(dirVideo, "vendor", "pradera-three.js"), "utf8"), /CCDIKSolver/); assert.match(fs.readFileSync(path.join(raiz, "scripts", "three-entrada.js"), "utf8"), /CCDIKSolver, OutlineEffect|OutlineEffect, CCDIKSolver/);
  const tp = fs.readFileSync(path.join(dirVideo, "THIRD_PARTY.md"), "utf8"); for (const x of ["cth9191/animate", "7e5eb56", "motion-design-skill", "d77a9fc", "MIT"]) assert.ok(tp.includes(x), "THIRD_PARTY sin " + x);
});

test("skills del animador: 6 skills de animación con frontmatter, concisas (≤ 5.000 caracteres c/u) y cada `PK.x` que nombran existe en el kit", () => {
  const ids = ["animacion-principios", "animacion-actuacion", "animacion-interaccion", "animacion-papel-recortado", "animacion-3d-quaternius", "animacion-collage"];
  for (const id of ids) {
    const txt = fs.readFileSync(path.join(raiz, "skills", id + ".md"), "utf8"), sk = parseSkill(id, txt, "extension" as never) as { name: string; description: string; triggers: string[]; body: string };
    assert.ok(sk.name && sk.description.length > 40 && sk.triggers.length >= 3, id); assert.ok(sk.body.length <= 5000, `${id}: ${sk.body.length}`);
    for (const m of txt.matchAll(/PK\.([a-zA-Z0-9]+)(?:\.([a-zA-Z0-9]+))?/g)) { const v = K[m[1]]; assert.ok(v !== undefined, `${id}: PK.${m[1]} no existe`); if (m[2] && typeof v === "object" && !/^[A-Z]/.test(m[2])) assert.ok(m[2] in v, `${id}: PK.${m[1]}.${m[2]} no existe`); }
  }
});

test("caja real (Chrome): los 4 ejemplos pasan la prueba dentro del tope por cuadro (mediana de los cuadros medidos, no el máximo: un solo cuadro lento por el equipo no es el costo típico); el 3D carga Quaternius y sus texturas SIN red; mismo t = mismos píxeles", async () => {
  const v = await abrirValidador();
  try {
    for (const [n, estilo] of [["monitos-mundo", "2d"], ["monitos-desfile", "2d"], ["papel-sobre-imagen", "2d"], ["quaternius-camina", "3d"]] as const) {
      const r = await v.validar({ codigo: ejemplo(n), estilo, len: 5, semilla: 7 });
      assert.equal(r.ok, true, `${n}: ${r.errores.join(" | ")}`); { const o = [...r.medidas.ms].sort((x, y) => x - y), mediana = o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2; assert.ok(o.length >= 3 && mediana <= SIM.LIMITES.msCuadro, `${n}: mediana ${mediana} ms (tope ${SIM.LIMITES.msCuadro}) de ${r.medidas.ms}`); }
    }
    const a = await v.cuadros({ codigo: ejemplo("quaternius-camina"), estilo: "3d", len: 5, semilla: 7 }, [1.2, 3.3]), b = await v.cuadros({ codigo: ejemplo("quaternius-camina"), estilo: "3d", len: 5, semilla: 7 }, [1.2, 3.3]);
    assert.deepEqual(a, b); assert.notEqual(a[0], a[1]);
    // texturas embebidas del GLB: llegan como bytes y se decodifican con createImageBitmap(Blob) dentro de la caja (sin fetch); si faltara una, el código lanza
    const tex = `PK.cuadro(null, t, w, h, paleta); PK.q3d.luces(THREE, escena); var o = PK.q3d.personaje(THREE, escena, "quaternius/hombre", { clip: "Idle_Loop", t: t });
var conMapa = 0; o.traverse(function (x) { if (x.isMesh && x.material.map && x.material.map.image && x.material.map.image.width > 0) conMapa++; });
if (PK.avisos().length) throw new Error(PK.avisos().join("; ")); if (conMapa < 3) throw new Error("mallas con textura: " + conMapa);
camara.position.set(0, 1.2, 2.6); camara.lookAt(0, 1.1, 0); o.rotation.y = t;`;
    const r3 = await v.validar({ codigo: tex, estilo: "3d", len: 2, semilla: 1 }); assert.equal(r3.ok, true, r3.errores.join(" | "));
  } finally { await v.cerrar(); }
});

test("motor 3D (2026-11-27): la caminata frena sin clavarse y dobla en curva; el acabado (contorno, resplandor, viñeta) y las sombras proyectadas corren en la caja dentro del tope", async () => {
  const q = (PK as unknown as { q3d: { camino(p: number[][], t: number, t0: number, t1: number, o?: object): { pos: number[]; rotY: number; avance: number; vel: number; paso: number; quieto: number } } }).q3d;
  const ruta = [[-3, 2.5], [0, 0], [2, -1.5]], en = (t: number) => q.camino(ruta, t, 0, 4, { frenado: 0.25 });
  const av = [0, 0.5, 1, 2, 3, 3.5, 3.9, 4].map(t => en(t).avance); for (let i = 1; i < av.length; i++) assert.ok(av[i] >= av[i - 1], "el avance nunca retrocede");
  assert.ok(Math.abs(en(4).avance - (Math.hypot(3, 2.5) + Math.hypot(2, 1.5))) < 1e-6, "llega al final del camino");
  assert.ok(en(3.9).vel < en(2).vel * 0.5, "frena al llegar"); assert.ok(en(2).quieto < 0.01 && en(3.95).quieto > 1, "el peso del Idle sube al frenar");
  assert.ok(Math.abs(en(2).paso - en(2).avance / 1.4) < 1e-9, "paso = segundos de clip a 1,4 m/s");
  const esquina = ruta[0], dAntes = Math.atan2(0 - esquina[0], 0 - esquina[1]), dDespues = Math.atan2(2, -1.5), L1 = Math.hypot(3, 2.5);
  let tEsq = 0; for (let t = 0; t <= 4; t += 0.005) if (Math.abs(en(t).avance - L1) < Math.abs(en(tEsq).avance - L1)) tEsq = t;
  const r = en(tEsq).rotY, entre = (a: number, b: number, x: number) => x > Math.min(a, b) - 1e-6 && x < Math.max(a, b) + 1e-6;
  assert.ok(entre(dAntes, dDespues, r) && Math.abs(r - dAntes) > 0.02 && Math.abs(r - dDespues) > 0.02, `cerca de la esquina el rumbo va entre los dos tramos (${r})`);
  const lineal = q.camino(ruta, 2, 0, 4, { frenado: 0, arranque: 0 }); assert.ok(Math.abs(lineal.avance - (Math.hypot(3, 2.5) + Math.hypot(2, 1.5)) / 2) < 1e-6, "sin frenado es lineal, como antes");
  const v = await abrirValidador();
  try {
    const codigo = `PK.cuadro(null, t, w, h, paleta); var c = PK.q3d.camino([[-2, 1], [0, 0], [1.5, -1]], t, -0.3, 1.8, { frenado: 0.2 });
PK.q3d.luces(THREE, escena, paleta, { centro: c.pos }); PK.q3d.suelo(THREE, escena, paleta.tenue, 30);
PK.q3d.personaje(THREE, escena, "quaternius/hombre", { clip: "Walk_Loop", t: c.paso, pos: c.pos, rotY: c.rotY, mezcla: [{ clip: "Idle_Loop", t: t, peso: c.quieto }] });
var m = PK.q3d.malla(THREE, escena, new THREE.BoxGeometry(1, 1, 1), paleta.acento, { pos: [1, 0.5, 0.5], rot: [0, t * 2, 0], brillo: 0.6 });
if (!m.castShadow) throw new Error("la malla no proyecta sombra"); var sol = escena.children.filter(function (x) { return x.isDirectionalLight && x.castShadow; }).length; if (sol !== 1) throw new Error("sol con sombra: " + sol);
PK.q3d.acabado(escena, { contorno: 1, resplandor: 0.5, vineta: 0.3 }); if (!escena.userData.acabado.contorno) throw new Error("sin acabado");
PK.q3d.seguir(camara, c.pos, { dist: 3.4, alto: 1.4, angulo: 0.9 + t * 0.3, fov: 38 });`;
    const r3 = await v.validar({ codigo, estilo: "3d", len: 2, semilla: 3 }); assert.equal(r3.ok, true, r3.errores.join(" | "));
    const a = await v.cuadros({ codigo, estilo: "3d", len: 2, semilla: 3 }, [0.5, 0.5, 1.2]); assert.equal(a[0], a[1], "mismo t = mismos píxeles también con acabado"); assert.notEqual(a[0], a[2]);
    const sin = await v.cuadros({ codigo: codigo.split("\n").filter(l => !l.includes("PK.q3d.acabado")).join("\n"), estilo: "3d", len: 2, semilla: 3 }, [0.5]); assert.notEqual(sin[0], a[0], "el acabado cambia el cuadro");
    const dos = `PK.cuadro(ctx, t, w, h, paleta); var x = function (tt) { return w * (0.1 + 0.8 * PK.seg(tt, 0, 1)); };
PK.desenfoque(ctx, t, function (tt) { ctx.fillStyle = paleta.acento; ctx.beginPath(); ctx.arc(x(tt), h * 0.5, 160, 0, 6.2832); ctx.fill(); }, { n: 4, obturador: 0.1 });
PK.personaje("mishi").en(w * 0.5, h * 0.85).tam(500).mira([x(t), h * 0.5]).accion("quieto", t).dibujar();`;
    const r2 = await v.validar({ codigo: dos, estilo: "2d", len: 1, semilla: 3 }); assert.equal(r2.ok, true, r2.errores.join(" | "));
  } finally { await v.cerrar(); }
});
