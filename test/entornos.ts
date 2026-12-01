import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alturaMarea, avistamiento, ENTORNOS, esEntorno, horasMarea, intensidadFloracion, limiteAgua, MAREA_ALTA, minutosFloracion, PASARELA, sueloEntorno, TRAVESIAS_AUCAR } from "../src/entornos";
import { ordenar } from "../src/praderas";
import { ANIM_FAUNA, giroModelo, PERSONAJES } from "../src/personajes";
import { MapaNav, perfilDe, ruta } from "../webview/navegacion";

const hour = 3_600_000;
assert.equal(alturaMarea(0, 6), MAREA_ALTA);
assert.equal(alturaMarea(6 * hour, 6), -MAREA_ALTA);
assert.equal(alturaMarea(12 * hour, 6), MAREA_ALTA);
assert(Math.abs(alturaMarea(hour, 2)) < 1e-9);
assert.equal(horasMarea("0,25"), 0.25);
assert.equal(horasMarea(-1), 6);
assert.equal(esEntorno("toString"), false);
assert.deepEqual([ENTORNOS.playa, ENTORNOS.desierto, ENTORNOS.chiloe], ["La Serena", "Atacama", "Isla Aucar · Chiloé"]);
assert.equal(minutosFloracion(0),6);
assert.equal(intensidadFloracion(0,1),0);
assert.equal(intensidadFloracion(21,1),1);
assert.equal(intensidadFloracion(45,1),0);
assert.equal(intensidadFloracion(81,1),1);
assert.equal(avistamiento(12),null);
assert.equal(avistamiento(21)?.jump,false);
assert.equal(avistamiento(35),null);
assert.equal(avistamiento(94)?.jump,true);
assert.equal(ordenar([{ id:"p1", name:"Norte", orden:0, entorno:"desierto", floracionMin:9 }])[0].floracionMin,9);
assert.equal(ordenar([{ id: "p1", name: "Costa", orden: 2, entorno: "chiloe", mareaHoras: 4 }])[0].mareaHoras, 4);
assert.equal(sueloEntorno("desierto",0,0), 0);
assert(sueloEntorno("playa",0,0) > limiteAgua("playa"));
assert(sueloEntorno("playa",0,-12) < limiteAgua("playa"));
assert(sueloEntorno("chiloe",4.75,5.5) < -MAREA_ALTA);
for (const [x,z] of PASARELA) assert(sueloEntorno("chiloe",x,z) > limiteAgua("chiloe") + .05);
const nav = new MapaNav([], { radio: 18, seco: (x,z) => sueloEntorno("chiloe",x,z) > limiteAgua("chiloe") + .05 });
assert.equal(giroModelo("samoyedo.glb"), Math.PI);
assert.deepEqual(Object.values(PERSONAJES).map(p => p.nombre), ["Lia","Homura","Tuerca","Timón","Kawaii"]);
for (const kind of ["zorro", "mapache"]) {
  assert.equal(giroModelo(kind+".glb"), 0);
  const grid = nav.grilla(perfilDe(kind), false);
  for (const [x,z] of TRAVESIAS_AUCAR.bosque) {
    assert(ruta(nav,grid,0,0,x,z), kind + " puede cruzar al bosque en pleamar");
    assert(ruta(nav,grid,x,z,0,0), kind + " puede volver a la isla en pleamar");
  }
  const glb = readFileSync("media/models/" + kind + ".glb");
  assert.equal(glb.toString("ascii",0,4),"glTF");
  const json = JSON.parse(glb.toString("utf8",20,20+glb.readUInt32LE(12)));
  assert.deepEqual(json.animations.map((a: {name:string})=>a.name), ["walk","run","idle","work","sleep","celebrate","wave",...ANIM_FAUNA[kind]]);
  if (kind === "mapache") assert(json.nodes.some((node: { name: string }) => node.name === "Carga"));
  const walk = json.animations[0];
  assert.equal(walk.channels.filter((c: {target:{path:string}})=>c.target.path==="rotation").length,6);
  assert(json.meshes.some((m: {primitives:{attributes:Record<string,number>}[]}) => m.primitives.some(p => p.attributes.COLOR_0 !== undefined)));
}
console.log("Mareas, persistencia de paisajes, pasarela navegable en pleamar y clips de la fauna OK.");
