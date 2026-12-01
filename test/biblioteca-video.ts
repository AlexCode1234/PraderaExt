/**
 * Biblioteca de plantillas de video (2026-11-21), entrada→salida, sin red ni IA:
 *  validación del formato · guardado atómico · dedupe por hash · búsqueda con puntaje · anti-repetición · guardarDesdeEscena · semilla.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BibliotecaVideo, FORMATO_TPL, MOTOR_PRADERA, PROCEDENCIA_SEMILLA, FORMATOS_SEMILLA, hashDe, plantillasSemilla, validarPlantilla, buscar, instanciarEscena, type PlantillaVideo } from "../src/runner/bibliotecaVideo";
import { catalogo, validarGuion } from "../src/runner/guion";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bibvid-"));
const AHORA = new Date("2026-11-21T12:00:00Z");
const nueva = () => new BibliotecaVideo(path.join(tmp(), "biblioteca-video"), () => AHORA);

function tpl(o: Partial<PlantillaVideo> & { id: string }): PlantillaVideo {
  const base = {
    formato: FORMATO_TPL, nombre: o.id, descripcion: "", motor: MOTOR_PRADERA, estilos: [], etiquetas: [], necesita: {}, durTipica: 4, aspectos: ["9:16"],
    parametros: [{ clave: "texto", tipo: "texto" as const, defecto: o.id }], cuerpo: { tipo: "escena-pradera" as const, escena: { formato: "bloque", datos: { texto: o.id } } },
    procedencia: { origen: "manual" as const, detalle: "a mano", fecha: AHORA.toISOString(), hash: "" }, metricas: { usos: 0, pasoHoja: 0, ultimoUso: null }, ...o,
  } as PlantillaVideo;
  base.procedencia = { ...base.procedencia, hash: hashDe(base) };
  return base;
}
const sinTmp = (b: BibliotecaVideo) => fs.readdirSync(b.dir).filter(f => f.endsWith(".tmp"));

test("validación: una plantilla correcta pasa y se le calcula el hash si falta", () => {
  const t = tpl({ id: "a" }); const x = JSON.parse(JSON.stringify(t)); x.procedencia.hash = "";
  const v = validarPlantilla(x);
  assert.equal(v.ok, true, v.errores.join("|"));
  assert.equal(v.plantilla!.procedencia.hash, hashDe(t));
});
test("validación: rechaza formato ajeno, id peligroso, motor/cuerpo incoherentes, ruta con «..» y hash alterado", () => {
  const mal = (m: (x: any) => void, re: RegExp) => { const x = JSON.parse(JSON.stringify(tpl({ id: "a" }))); m(x); const v = validarPlantilla(x); assert.equal(v.ok, false); assert.match(v.errores.join("|"), re); };
  mal(x => { x.formato = "otro/1"; }, /formato/);
  mal(x => { x.id = "../fuga"; }, /«id»/);
  mal(x => { x.motor = "remotion"; }, /escena-pradera/);
  mal(x => { x.cuerpo = { tipo: "archivo", ruta: "../../etc/passwd" }; x.motor = "remotion"; }, /ruta relativa/);
  mal(x => { x.cuerpo = { tipo: "archivo", ruta: "C:/Windows/x" }; x.motor = "remotion"; }, /ruta relativa/);
  mal(x => { x.parametros.push({ clave: "texto", tipo: "texto" }); }, /repetido/);
  mal(x => { x.parametros = [{ clave: "m", tipo: "opciones", opciones: ["a"], defecto: "b" }]; }, /opciones/);
  mal(x => { x.aspectos = []; }, /aspectos/);
  mal(x => { x.metricas = { usos: 1, pasoHoja: 2, ultimoUso: null }; }, /metricas/);
  mal(x => { x.cuerpo.escena.datos.texto = "alterado"; }, /hash no coincide/);
  mal(x => { x.procedencia = { origen: "importada", detalle: "web", fecha: AHORA.toISOString(), hash: "" }; }, /url.*licencia/);
  assert.equal(validarPlantilla("no soy objeto").ok, false);
});
test("validación: un motor ajeno con cuerpo «codigo» y procedencia importada completa es válido", () => {
  const x = { ...tpl({ id: "rem-1" }), motor: "remotion", cuerpo: { tipo: "codigo", lenguaje: "tsx", codigo: "export const V = () => null;" },
    procedencia: { origen: "importada", detalle: "repo X", fecha: AHORA.toISOString(), hash: "", url: "https://ejemplo.org/x", licencia: "MIT" } };
  const v = validarPlantilla(x); assert.equal(v.ok, true, v.errores.join("|"));
});

test("guardado atómico: queda el .json y el índice, sin temporales; un rename que falla no deja basura ni deja la plantilla a medias", () => {
  const b = nueva();
  const r = b.guardar(tpl({ id: "uno" }));
  assert.deepEqual([r.guardada, r.id], [true, "uno"]);
  assert.deepEqual(fs.readdirSync(b.dir).sort(), ["indice.json", "uno.json"]);
  assert.deepEqual(sinTmp(b), []);
  assert.equal(b.obtener("uno")!.nombre, "uno");
  fs.mkdirSync(path.join(b.dir, "dos.json"));                                                      // el rename final falla de verdad (destino = carpeta)
  assert.throws(() => b.guardar(tpl({ id: "dos" })));
  assert.deepEqual(sinTmp(b), [], "no deja temporales");
  assert.equal(b.obtener("dos"), undefined, "no quedó a medias");
  fs.rmdirSync(path.join(b.dir, "dos.json"));
  assert.deepEqual(b.listar().map(p => p.id), ["uno"]);
});
test("un JSON dañado en la carpeta se ignora y un índice dañado se reconstruye", () => {
  const b = nueva(); b.guardar(tpl({ id: "uno" }));
  fs.writeFileSync(path.join(b.dir, "roto.json"), "{no es json", "utf8");
  fs.writeFileSync(path.join(b.dir, "indice.json"), "basura", "utf8");
  assert.deepEqual(b.listar().map(p => p.id), ["uno"]);
  assert.equal(b.guardar(tpl({ id: "uno-bis", parametros: [{ clave: "texto", tipo: "texto", defecto: "otro" }] })).guardada, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(b.dir, "indice.json"), "utf8")).items.uno.hash, b.obtener("uno")!.procedencia.hash);
});

test("dedupe: el mismo contenido no se duplica (aunque cambie nombre o id); mismo id con otro contenido recibe id nuevo; métricas ajenas se reinician", () => {
  const b = nueva();
  assert.equal(b.guardar(tpl({ id: "a" })).guardada, true);
  const igual = { ...tpl({ id: "a" }), id: "otro-id", nombre: "Otro nombre" };
  assert.deepEqual(b.guardar(igual), { guardada: false, duplicada: true, id: "a", motivo: "ya existe una plantilla con el mismo contenido" });
  const choque = tpl({ id: "a", parametros: [{ clave: "texto", tipo: "texto", defecto: "distinto" }] });
  const r = b.guardar(choque); assert.equal(r.guardada, true); assert.match(r.id!, /^a-[0-9a-f]{6}$/);
  assert.equal(b.listar().length, 2);
  const conExito = tpl({ id: "b", metricas: { usos: 50, pasoHoja: 50, ultimoUso: AHORA.toISOString() } });
  b.guardar(conExito); assert.deepEqual(b.obtener("b")!.metricas, { usos: 0, pasoHoja: 0, ultimoUso: null });
});

test("búsqueda: etiquetas, estilo, texto, aspecto, motor y necesidades filtran/puntúan con razones; orden determinista", () => {
  const a = tpl({ id: "oferta", etiquetas: ["anuncio", "oferta"], estilos: ["neon"], aspectos: ["9:16", "1:1"], descripcion: "Oferta con cuenta regresiva" });
  const g = tpl({ id: "grafico", etiquetas: ["dato"], estilos: ["suizo"], necesita: { datos: true, imagenes: true }, aspectos: ["16:9"] });
  const rem = tpl({ id: "remo", motor: "remotion", etiquetas: ["anuncio"], cuerpo: { tipo: "codigo", lenguaje: "tsx", codigo: "x" }, aspectos: ["9:16"] });
  const todas = [g, rem, a];
  const h1 = buscar(todas, { etiquetas: ["Anuncio"], estilos: ["neon"] });
  assert.deepEqual(h1.map(h => h.plantilla.id), ["oferta", "remo"]);                                    // «Anuncio» ≡ anuncio; el gráfico no calza
  assert.ok(h1[0].puntaje > h1[1].puntaje);
  assert.ok(h1[0].razones.some(r => r.startsWith("estilo «neon» +4")));
  assert.deepEqual(buscar(todas, { texto: "cuenta regresiva" }).map(h => h.plantilla.id), ["oferta"]);
  assert.deepEqual(buscar(todas, { etiquetas: ["anuncio"], motor: "remotion" }).map(h => h.plantilla.id), ["remo"]);
  assert.deepEqual(buscar(todas, { etiquetas: ["dato"], aspecto: "9:16" }).map(h => h.plantilla.id), []);
  assert.deepEqual(buscar(todas, { etiquetas: ["dato"], tiene: { imagenes: false } }).map(h => h.plantilla.id), [], "necesita imágenes y no hay");
  assert.deepEqual(buscar(todas, { etiquetas: ["dato"], tiene: { imagenes: true } }).map(h => h.plantilla.id), ["grafico"]);
  assert.deepEqual(buscar(todas, {}).map(h => h.plantilla.id), ["grafico", "oferta", "remo"], "sin criterio: empate por id");
  assert.deepEqual(buscar(todas, {}), buscar([...todas].reverse(), {}), "no depende del orden de entrada");
  assert.equal(buscar(todas, { limite: 1 }).length, 1);
});
test("búsqueda: el éxito (pasó hoja / usos) sube el puntaje y los fracasos lo bajan", () => {
  const bueno = tpl({ id: "bueno", etiquetas: ["x"], metricas: { usos: 10, pasoHoja: 10, ultimoUso: null } });
  const malo = tpl({ id: "malo", etiquetas: ["x"], metricas: { usos: 10, pasoHoja: 0, ultimoUso: null } });
  const nuevo = tpl({ id: "nuevo", etiquetas: ["x"] });
  assert.deepEqual(buscar([malo, nuevo, bueno], { etiquetas: ["x"] }).map(h => h.plantilla.id), ["bueno", "nuevo", "malo"]);
});
test("anti-repetición: la usada en el video anterior baja más que la de hace 3 videos; fuera de la ventana no pesa", () => {
  const A = tpl({ id: "a", etiquetas: ["x"] }), B = tpl({ id: "b", etiquetas: ["x"] }), C = tpl({ id: "c", etiquetas: ["x"] });
  const pu = (hist: string[][], id: string, n?: number) => buscar([A, B, C], { etiquetas: ["x"], ultimosN: n }, hist).find(h => h.plantilla.id === id)!.puntaje;
  const base = pu([], "a");
  assert.ok(pu([["a"]], "a") < base);
  assert.ok(pu([["a"], [], []], "a") < pu([[], [], ["a"]], "a"));
  assert.equal(pu([[], [], [], [], [], ["a"]], "a"), base, "el 6.º video atrás queda fuera de la ventana de 5");
  assert.equal(pu([["a"]], "a", 0), base, "ultimosN = 0 apaga la penalización");
  assert.equal(buscar([A, B, C], { etiquetas: ["x"] }, [["a"], ["b"]])[0].plantilla.id, "c", "la no usada pasa primero");
});
test("registrarUsoVideo: suma usos, pasoHoja y último uso, persiste el historial y la búsqueda lo penaliza", () => {
  const b = nueva(); b.guardar(tpl({ id: "a", etiquetas: ["x"] })); b.guardar(tpl({ id: "b", etiquetas: ["x"], parametros: [{ clave: "texto", tipo: "texto", defecto: "b2" }] }));
  assert.equal(b.buscarPlantillas({ etiquetas: ["x"] })[0].plantilla.id, "a");
  b.registrarUsoVideo(["a", "a", "no-existe"], { pasoHoja: true });
  assert.deepEqual(b.obtener("a")!.metricas, { usos: 1, pasoHoja: 1, ultimoUso: AHORA.toISOString() });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(b.dir, "indice.json"), "utf8")).historial, [["a"]]);
  const hits = b.buscarPlantillas({ etiquetas: ["x"] });
  assert.equal(hits[0].plantilla.id, "b", "a fue usada en el último video");
  b.registrarUsoVideo(["b"]); assert.deepEqual(b.obtener("b")!.metricas.pasoHoja, 0);
});

const escenaBuena = () => ({ formato: "gancho", dur: 3, estilo: "neon", datos: { frase: "Hola", promesa: "Mundo" } });
test("guardarDesdeEscena: rechaza (y no escribe nada) si la hoja falló o no hay hoja", () => {
  const b = nueva(); const pr = { origen: "director" as const, detalle: "corrida 7" };
  for (const hoja of [{ ok: false }, { metricas: { ok: false } }, undefined]) {
    const r = b.guardarDesdeEscena(escenaBuena() as any, hoja as any, pr);
    assert.equal(r.guardada, false); assert.match(r.motivo!, /no pasó la hoja/);
  }
  assert.equal(fs.existsSync(b.dir), false, "ni siquiera crea la carpeta");
});
test("guardarDesdeEscena: con la hoja aprobada guarda con parámetros, procedencia y hash; repetir la misma escena es duplicada", () => {
  const b = nueva(); const pr = { origen: "director" as const, detalle: "corrida 7" };
  const r = b.guardarDesdeEscena(escenaBuena() as any, { metricas: { ok: true } }, pr, { etiquetas: ["Anuncio"] });
  assert.equal(r.guardada, true, JSON.stringify(r));
  const p = b.obtener(r.id!)!;
  assert.deepEqual(p.parametros.map(x => [x.clave, x.tipo, x.defecto]), [["frase", "texto", "Hola"], ["promesa", "texto", "Mundo"]]);
  assert.deepEqual([p.motor, p.estilos, p.etiquetas, p.durTipica, p.procedencia.origen, p.procedencia.detalle, p.procedencia.fecha], [MOTOR_PRADERA, ["neon"], ["gancho", "anuncio"], 3, "director", "corrida 7", AHORA.toISOString()]);
  assert.equal(p.procedencia.hash, hashDe(p));
  const otra = b.guardarDesdeEscena(escenaBuena() as any, { ok: true }, pr);
  assert.deepEqual([otra.guardada, otra.duplicada, otra.id], [false, true, r.id]);
  assert.equal(b.guardarDesdeEscena(escenaBuena() as any, { ok: true }, { origen: "importada", detalle: "x" }, { id: "zz" }).guardada, false, "importada sin url/licencia no pasa la validación");
});
test("instanciarEscena: los valores pisan los parámetros y el resto queda por defecto; un motor ajeno no se instancia", () => {
  const p = tpl({ id: "a", parametros: [{ clave: "texto", tipo: "texto", defecto: "base" }, { clave: "firma", tipo: "texto", defecto: "yo" }] });
  assert.deepEqual(instanciarEscena(p, { texto: "nuevo" }).datos, { texto: "nuevo", firma: "yo" });
  assert.equal((p.cuerpo as any).escena.datos.texto, "a", "no muta la plantilla");
  assert.throws(() => instanciarEscena({ ...p, cuerpo: { tipo: "codigo", lenguaje: "x", codigo: "y" } }), /no es una escena de Pradera/);
});

test("importar/exportar: una plantilla exportada se importa en otra biblioteca; la inválida da error legible; un JSON roto también", () => {
  const a = nueva(), b = nueva(); a.guardar(tpl({ id: "a", etiquetas: ["x"] })); a.registrarUsoVideo(["a"], { pasoHoja: true });
  const txt = a.exportar("a");
  assert.deepEqual(b.importar(txt), { guardadas: ["a"], duplicadas: [], errores: [] });
  assert.deepEqual(b.obtener("a")!.metricas, { usos: 0, pasoHoja: 0, ultimoUso: null }, "no hereda el éxito de otra instalación");
  assert.deepEqual(b.importar(txt).duplicadas, ["a"]);
  assert.match(b.importar(JSON.stringify([{ formato: "x" }])).errores[0], /^#1: .*formato/);
  assert.match(b.importar("{{").errores[0], /JSON válido/);
  assert.throws(() => a.exportar("../x"), /No existe/);
});

test("semilla: 10 formatos del catálogo → plantillas «Pradera, hecha a mano», válidas, con su escena compilable y sin duplicarse al re-sembrar", () => {
  const cat = catalogo();
  const sem = plantillasSemilla(cat, AHORA.toISOString());
  assert.equal(sem.length, FORMATOS_SEMILLA.length); assert.ok(sem.length >= 6 && sem.length <= 10);
  for (const p of sem) {
    assert.equal(validarPlantilla(p).ok, true, `${p.id}: ${validarPlantilla(p).errores.join("|")}`);
    assert.equal(p.procedencia.detalle, PROCEDENCIA_SEMILLA); assert.equal(p.motor, MOTOR_PRADERA);
    const g = validarGuion({ version: 1, aspecto: "9:16", estilo: "suizo", escenas: [{ ...instanciarEscena(p), dur: "auto" }] }, cat);
    assert.equal(g.ok, true, `${p.id}: ${g.errores.join("|")}`);
  }
  const b = nueva();
  assert.deepEqual(b.sembrar(cat), { nuevas: sem.length, existentes: 0 });
  assert.deepEqual(b.sembrar(cat), { nuevas: 0, existentes: sem.length });
  assert.equal(b.listar().length, sem.length);
  assert.equal(b.buscarPlantillas({ texto: "oferta cuenta regresiva" })[0].plantilla.id, "pradera-oferta");
  assert.equal(b.buscarPlantillas({ etiquetas: ["dato"], tiene: { imagenes: false } }).some(h => h.plantilla.necesita.imagenes), false);
});
