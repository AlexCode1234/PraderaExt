import { test } from "node:test";
import { strict as assert } from "node:assert";
import { Store } from "../src/store";
import {
  archivarMarca, asignarCuenta, borrarMarca, crearMarca, esArchivada, evaluarBorrado, problemaNombre, puedePublicar, renombrarMarca, resumenMarcas, cuentaDeMarca,
  avisoMoverBot, botsAgregables, cuentasCompartidas, marcaDeCuenta, RANURAS_PANTALLA,
  type GrupoCuentas,
} from "../src/gruposCuentas";
import { renderMarcas, marcasUI, type DatosMarcas } from "../webview/marcas";
import type { AccountInfo, AccountService } from "../src/services";

const cuenta = (id: string, service: AccountService): AccountInfo => ({ id, name: id, service, fields: {}, secretsSet: {}, ready: true });
const disponibles = [cuenta("ig-a", "instagram"), cuenta("ig-b", "instagram"), cuenta("yt-a", "youtube"), cuenta("li-a", "linkedin")];

test("crear: agrega la marca vacía y recorta el nombre", () => {
  const gs = crearMarca([], "  Cliente Uno ", "m1");
  assert.deepEqual(gs, [{ id: "m1", nombre: "Cliente Uno", cuentas: {} }]);
  assert.throws(() => crearMarca(gs, "   ", "m2"), /Escribe un nombre/);
  assert.throws(() => crearMarca(gs, "x".repeat(61), "m2"), /hasta 60/);
});

test("nombre duplicado: se rechaza sin distinguir mayúsculas, pero renombrarse a sí misma sí vale", () => {
  const gs = crearMarca(crearMarca([], "Cliente Uno", "m1"), "Cliente Dos", "m2");
  assert.throws(() => crearMarca(gs, "cliente uno", "m3"), /Ya existe una marca llamada/);
  assert.throws(() => renombrarMarca(gs, "m2", "CLIENTE UNO"), /Ya existe/);
  assert.equal(problemaNombre(gs, "Cliente Uno", "m1"), null);
  assert.equal(renombrarMarca(gs, "m1", "CLIENTE UNO").find(g => g.id === "m1")!.nombre, "CLIENTE UNO");
});

test("renombrar: cambia solo esa marca y conserva cuentas; una marca borrada da error claro", () => {
  const base: GrupoCuentas[] = [{ id: "m1", nombre: "Uno", cuentas: { instagram: "ig-a" } }, { id: "m2", nombre: "Dos", cuentas: {} }];
  const sig = renombrarMarca(base, "m1", "Uno renovado");
  assert.deepEqual(sig[0], { id: "m1", nombre: "Uno renovado", cuentas: { instagram: "ig-a" } });
  assert.deepEqual(sig[1], base[1]);
  assert.deepEqual(base[0].nombre, "Uno");            // no muta la entrada
  assert.throws(() => renombrarMarca(base, "fantasma", "X"), /ya no existe/);
});

test("asignar cuenta: una por red, se cambia, se quita y se rechaza una cuenta de otra red o ausente", () => {
  let gs = crearMarca([], "Uno", "m1");
  gs = asignarCuenta(gs, "m1", "instagram", "ig-a", disponibles);
  gs = asignarCuenta(gs, "m1", "youtube", "yt-a", disponibles);
  assert.deepEqual(gs[0].cuentas, { instagram: "ig-a", youtube: "yt-a" });
  gs = asignarCuenta(gs, "m1", "instagram", "ig-b", disponibles);               // cambia, no suma
  assert.equal(gs[0].cuentas.instagram, "ig-b");
  assert.throws(() => asignarCuenta(gs, "m1", "linkedin", "ig-a", disponibles), /ya no está disponible para LinkedIn/);
  assert.throws(() => asignarCuenta(gs, "m1", "tiktok", "ausente", disponibles), /TikTok/);
  gs = asignarCuenta(gs, "m1", "youtube", null, disponibles);                  // «Sin cuenta»
  assert.deepEqual(gs[0].cuentas, { instagram: "ig-b" });
  assert.equal(cuentaDeMarca(gs, "m1", "instagram"), "ig-b");
  assert.throws(() => cuentaDeMarca(gs, "m1", "youtube"), /no tiene cuenta/);
});

test("archivar y restaurar: marca la bandera, guarda el motivo y los bots la conservan", () => {
  let gs: GrupoCuentas[] = [{ id: "m1", nombre: "Uno", cuentas: { instagram: "ig-a" } }];
  assert.equal(puedePublicar(gs[0]), true);
  gs = archivarMarca(gs, "m1", true, " cliente pausado ");
  assert.equal(esArchivada(gs[0]), true);
  assert.equal(puedePublicar(gs[0]), false);
  assert.equal(gs[0].nota, "cliente pausado");
  assert.deepEqual(gs[0].cuentas, { instagram: "ig-a" });
  const bots = [{ id: "b1", grupoCuentas: "m1" }];
  assert.equal(resumenMarcas(gs, bots)[0].bots, 1);                              // los bots siguen en la marca
  gs = archivarMarca(gs, "m1", false);
  assert.equal(esArchivada(gs[0]), false);
  assert.equal(puedePublicar(gs[0]), true);
  assert.equal("archivada" in gs[0], false);
  assert.equal(gs[0].nota, "cliente pausado");                                  // restaurar no pierde el apunte
});

test("borrar: bloqueado con bots o publicaciones (y ofrece archivar); libre si la marca está vacía", () => {
  const gs: GrupoCuentas[] = [{ id: "m1", nombre: "Uno", cuentas: {} }, { id: "m2", nombre: "Dos", cuentas: {} }];
  const bots = [{ id: "b1", grupoCuentas: "m1" }, { id: "b2" }];
  const v = evaluarBorrado("m1", bots, []);
  assert.equal(v.ok, false);
  if (!v.ok) { assert.match(v.motivo, /tiene 1 bot\./); assert.match(v.motivo, /Archívala/); assert.equal(v.ofrecerArchivar, true); }
  assert.throws(() => borrarMarca(gs, "m1", bots, []), /No se puede borrar/);
  // sin bots pero con publicaciones de un bot que ya no está en la lista: no se atribuyen, así que solo cuentan las de bots vivos
  const conPubs = evaluarBorrado("m1", [{ id: "b1", grupoCuentas: "m1" }], [{ botId: "b1" }, { botId: "b1" }]);
  assert.equal(conPubs.ok, false);
  if (!conPubs.ok) assert.match(conPubs.motivo, /1 bot y 2 publicaciones/);
  assert.deepEqual(borrarMarca(gs, "m2", bots, [{ botId: "b1" }]).map(g => g.id), ["m1"]);
  assert.throws(() => borrarMarca(gs, "fantasma", bots, []), /ya no existe/);
});

test("datos viejos sin archivada ni nota siguen válidos y cuentan como activos", () => {
  const viejo = JSON.parse('[{"id":"h","nombre":"TuCanal","cuentas":{"instagram":"ig-h"}}]') as GrupoCuentas[];
  assert.equal(esArchivada(viejo[0]), false);
  assert.equal(puedePublicar(viejo[0]), true);
  assert.deepEqual(resumenMarcas(viejo, [{ id: "b", grupoCuentas: "h" }]), [{ id: "h", nombre: "TuCanal", archivada: false, redes: ["instagram"], bots: 1, publicaciones: 0 }]);
  assert.equal(puedePublicar(undefined), true);
});

test("el almacén conserva archivada y nota al editar las cuentas del grupo, y guarda la lista de la pantalla", async () => {
  const datos = new Map<string, unknown>();
  const store = new Store({ globalState: { get: (k: string, d: unknown) => datos.get(k) ?? d, update: async (k: string, v: unknown) => { datos.set(k, v); } } } as never);
  const g = await store.guardarGrupo("Uno", { instagram: "ig-a" });
  await store.guardarMarcas(archivarMarca(store.gruposCuentas, g.id, true, "pausa"));
  await store.guardarGrupo("Uno", { instagram: "ig-b" }, g.id);
  const guardada = store.gruposCuentas.find(x => x.id === g.id)!;
  assert.equal(guardada.archivada, true);
  assert.equal(guardada.nota, "pausa");
  assert.equal(guardada.cuentas.instagram, "ig-b");
});

// ---------------------------------------------------------------- ronda de correcciones tras QA
const conS3 = [...disponibles, cuenta("s3-a", "s3"), cuenta("s3-b", "s3")];
const esc = (x: unknown) => String(x ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** Un elemento mínimo: el HTML queda en innerHTML y ningún control existe (solo se mira lo que se pinta). */
function pintar(d: DatosMarcas) {
  const el = { innerHTML: "", querySelector: (q: string) => q === ".x" || q === "#mPanel" ? { onclick: null } : null, querySelectorAll: () => [] as unknown[] };
  const tablero = { pintar: (e: { innerHTML: string }) => { e.innerHTML = "TABLERO"; }, abrir: () => {}, recibir: () => {} };
  renderMarcas(el as never, d, () => {}, esc, () => {}, () => {}, () => {}, tablero as never);
  return el.innerHTML;
}

test("S3/R2 es una ranura de la marca: se asigna, se quita y solo acepta cuentas s3", () => {
  let gs = crearMarca([], "Uno", "m1");
  gs = asignarCuenta(gs, "m1", "s3", "s3-a", conS3);
  assert.deepEqual(gs[0].cuentas, { s3: "s3-a" });
  assert.throws(() => asignarCuenta(gs, "m1", "s3", "ig-a", conS3), /Almacenamiento \(S3\/R2\)/);
  gs = asignarCuenta(gs, "m1", "s3", null, conS3);
  assert.deepEqual(gs[0].cuentas, {});
  assert.ok(RANURAS_PANTALLA.includes("s3"));
});

test("una cuenta no puede ser de dos marcas: se rechaza con la marca dueña; reasignar la propia sí vale", () => {
  let gs = crearMarca(crearMarca([], "Uno", "m1"), "Dos", "m2");
  gs = asignarCuenta(gs, "m1", "instagram", "ig-a", conS3);
  assert.throws(() => asignarCuenta(gs, "m2", "instagram", "ig-a", conS3), /Esa cuenta ya es de la marca «Uno»\./);
  assert.equal(marcaDeCuenta(gs, "ig-a", "m1"), undefined);
  assert.equal(marcaDeCuenta(gs, "ig-a", "m2")?.nombre, "Uno");
  assert.equal(asignarCuenta(gs, "m1", "instagram", "ig-a", conS3)[0].cuentas.instagram, "ig-a");
  assert.equal(asignarCuenta(gs, "m2", "instagram", "ig-b", conS3)[1].cuentas.instagram, "ig-b");
});

test("datos viejos con la misma cuenta en dos marcas: se leen y se avisa en ambas, sin romper", () => {
  const viejo: GrupoCuentas[] = [{ id: "m1", nombre: "Uno", cuentas: { instagram: "ig-a", s3: "s3-a" } }, { id: "m2", nombre: "Dos", cuentas: { instagram: "ig-a" } }];
  assert.deepEqual(cuentasCompartidas(viejo, "m1"), [{ ranura: "instagram", cuentaId: "ig-a", conMarcas: ["Dos"] }]);
  assert.deepEqual(cuentasCompartidas(viejo, "m2"), [{ ranura: "instagram", cuentaId: "ig-a", conMarcas: ["Uno"] }]);
  assert.deepEqual(cuentasCompartidas(viejo, "fantasma"), []);
  const datos = (sel: string): DatosMarcas => { marcasUI.pestana = "marcas"; marcasUI.sel = sel; return { grupos: viejo, bots: [], publicaciones: [], cuentas: conS3 }; };
  assert.match(pintar(datos("m1")), /también es de la marca «Dos»/);
  assert.match(pintar(datos("m2")), /también es de la marca «Uno»/);
});

test("pantalla: fila de almacenamiento S3/R2 con su explicación, selector con las cuentas s3 y «Sin cuenta»", () => {
  const d: DatosMarcas = { grupos: [{ id: "m1", nombre: "Uno", cuentas: { s3: "s3-a" } }], bots: [], publicaciones: [], cuentas: conS3 };
  marcasUI.pestana = "marcas"; marcasUI.sel = "m1";
  const h = pintar(d);
  assert.match(h, /<b>Almacenamiento \(S3\/R2\)<\/b>/);
  assert.match(h, /entregar el video a Instagram y Threads/);
  assert.match(h, /<select data-red="s3"[^>]*><option value="">Sin cuenta<\/option><option value="s3-a" selected[^>]*>s3-a<\/option><option value="s3-b"/);
  assert.match(pintar({ ...d, cuentas: [] }), /data-conectar="s3"/);                       // sin cuentas s3: «Conectar»
});

test("selector de cuenta: las de otra marca salen deshabilitadas con el nombre de la dueña", () => {
  const d: DatosMarcas = { grupos: [{ id: "m1", nombre: "Uno", cuentas: { instagram: "ig-a" } }, { id: "m2", nombre: "Dos", cuentas: {} }], bots: [], publicaciones: [], cuentas: conS3 };
  marcasUI.pestana = "marcas"; marcasUI.sel = "m2";
  const h = pintar(d);
  assert.match(h, /<option value="ig-a"\s+disabled>ig-a · ya es de la marca «Uno»<\/option>/);
  assert.match(h, /<option value="ig-b"\s+>ig-b<\/option>/);
});

test("bots de la marca: «Quitar» por bot, «Agregar bot» con los sin marca o de otra, y aviso al mover", () => {
  const grupos: GrupoCuentas[] = [{ id: "m1", nombre: "Uno", cuentas: {} }, { id: "m2", nombre: "Dos", cuentas: {} }];
  const bots = [{ id: "b1", name: "Mio", grupoCuentas: "m1" }, { id: "b2", name: "Libre" }, { id: "b3", name: "Ajeno", grupoCuentas: "m2" }];
  assert.deepEqual(botsAgregables(bots, "m1").map(b => b.id), ["b2", "b3"]);
  assert.equal(avisoMoverBot(bots[1], grupos, "m1"), null);                                 // sin marca: nada que avisar
  assert.equal(avisoMoverBot(bots[0], grupos, "m1"), null);                                 // ya es de ella
  assert.equal(avisoMoverBot(bots[2], grupos, "m1"), "«Ajeno» hoy es de la marca «Dos». Las piezas ya preparadas para «Dos» no se publicarán con «Uno».");
  marcasUI.pestana = "marcas"; marcasUI.sel = "m1"; marcasUI.moviendo = ""; marcasUI.agregar = "";
  const h = pintar({ grupos, bots, publicaciones: [], cuentas: conS3 });
  assert.match(h, /data-bot-quitar="b1"[^>]*>Quitar<\/button>/);
  assert.match(h, /id="mBotAgregar"/);
  assert.match(h, /<option value="b2" >Libre · sin marca<\/option><option value="b3" >Ajeno · hoy de «Dos»<\/option>/);
  assert.doesNotMatch(h, /<option value="b1"/);
  marcasUI.moviendo = "b3";                                                                   // espera confirmación
  const c = pintar({ grupos, bots, publicaciones: [], cuentas: conS3 });
  assert.match(c, /no se publicarán con «Uno»/);
  assert.match(c, /id="mBotMoverOk"/);
  marcasUI.moviendo = "";
});

test("una sola entrada Marcas con dos pestañas: la de Gasto pinta el tablero y no hay lista de marcas", () => {
  marcasUI.sel = null;
  marcasUI.pestana = "marcas";
  const m = pintar({ grupos: [], bots: [], publicaciones: [], cuentas: [] });
  assert.match(m, /role="tablist"/);
  assert.match(m, /id="mTab-marcas"[^>]*aria-selected="true"/);
  assert.match(m, /id="mTab-gasto"[^>]*aria-selected="false"/);
  marcasUI.pestana = "gasto";
  const g = pintar({ grupos: [], bots: [], publicaciones: [], cuentas: [] });
  assert.match(g, /id="mTab-gasto"[^>]*aria-selected="true"/);
  assert.match(g, />Gasto<\/button>/);
  assert.doesNotMatch(g, /Nueva marca/);
  marcasUI.pestana = "marcas";
});

test("lenguaje único: la pantalla no dice «grupo de cuentas» y los errores hablan de la marca", () => {
  marcasUI.sel = "m1"; marcasUI.pestana = "marcas";
  const h = pintar({ grupos: [{ id: "m1", nombre: "Uno", cuentas: {} }], bots: [], publicaciones: [], cuentas: conS3 });
  assert.doesNotMatch(h, /grupo/i);
  assert.match(h, /Cuentas por canal/);
  assert.throws(() => cuentaDeMarca([], "x", "instagram"), /Selecciona una marca/);
  assert.throws(() => cuentaDeMarca([{ id: "x", nombre: "Uno", cuentas: {} }], "x", "instagram"), /La marca «Uno» no tiene cuenta/);
});

test("el almacén aplica las mismas reglas que la pantalla: nombre repetido, cuenta de otra marca", async () => {
  const datos = new Map<string, unknown>();
  const store = new Store({ globalState: { get: (k: string, d: unknown) => datos.get(k) ?? d, update: async (k: string, v: unknown) => { datos.set(k, v); } } } as never);
  await store.guardarGrupo("Uno", { instagram: "ig-a" });
  await assert.rejects(store.guardarGrupo(" uno ", {}), /Ya existe una marca llamada/);
  await assert.rejects(store.guardarGrupo("Dos", { instagram: "ig-a" }), /Esa cuenta ya es de la marca «Uno»/);
  await assert.rejects(store.updateBot({ id: "x", grupoCuentas: "fantasma" }), /Esa marca ya no existe/);
});
