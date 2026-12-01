import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";

const { outputFiles } = await build({entryPoints:["src/runner/produccion/juezMontaje.ts"], bundle:true, platform:"node", format:"cjs", write:false});
const module = {exports:{}};
runInNewContext(outputFiles[0].text,{module, exports:module.exports, require:createRequire(import.meta.url), process, Buffer});
const {leerHallazgos, fallaDeHallazgo} = module.exports;
const nota = {id:"obs-1", escena:2, evidencia:"A los 8 s la taza se ve entera.", aplica:false, edicion:""};
const leer = (...hallazgos) => leerHallazgos(JSON.stringify({hallazgos}), ["obs-1"], 3);
assert.equal(leer(nota)[0].aplica,false);
assert.equal(leer({...nota,aplica:true,edicion:"Subir la taza para mostrar el asa."})[0].aplica,true);
for (const datos of [[],[nota,nota],[{...nota,escena:9}],[{...nota,aplica:true,edicion:"Sin cambio visible que precisar."}],[{...nota,id:"nuevo-1"}]]) assert.throws(()=>leer(...datos));
assert.throws(()=>leerHallazgos('{"insuficiente":true}',["obs-1"],3),/insuficiente/i);
// formato nuevo (2026-11-27): como_corregir entra como edicion (alias), campo desconocido = visual, y fallaDeHallazgo da la falla localizada
const nueva = {id:"obs-1", escena:2, t:8.5, campo:"composicion", aplica:true, evidencia:"A los 8 s la taza queda cortada contra el borde izquierdo.", que:"la taza queda cortada", como_corregir:"Mueve la taza hacia el centro del cuadro.", responsable:"animador"};
const h = leer(nueva)[0];
assert.equal(h.edicion, "Mueve la taza hacia el centro del cuadro.", "como_corregir se lee como edicion");
const plano = x => JSON.parse(JSON.stringify(x));   // el módulo corre en otro contexto de vm
assert.deepEqual(plano(fallaDeHallazgo(h)), {id:"obs-1", donde:{campo:"composicion", escena:2, t:8.5}, que:"la taza queda cortada", como_corregir:"Mueve la taza hacia el centro del cuadro.", responsable:"animador"});
assert.equal(leer({...nueva, edicion:"Otra indicación."})[0].edicion, "Otra indicación.", "si trae edicion, manda");
assert.equal(leer({...nueva, campo:"inventado"})[0].campo, "visual");
assert.throws(()=>leer({...nueva, como_corregir:"", edicion:""}), /incompleto/i, "aplica=true sin qué corregir sigue siendo inválido");
// formato viejo: se lee igual y la falla toma valores por defecto (visual, que = evidencia, como_corregir = edicion; el voz/guion declarado se enruta al director)
const vieja = fallaDeHallazgo(leer({...nota, aplica:true, edicion:"Subir la taza para mostrar el asa."})[0]);
assert.deepEqual(plano([vieja.donde, vieja.que, vieja.como_corregir, vieja.responsable]), [{campo:"visual", escena:2}, "A los 8 s la taza se ve entera.", "Subir la taza para mostrar el asa.", "animador"]);
assert.equal(fallaDeHallazgo(leer({...nueva, campo:"voz", responsable:"sonido"})[0]).responsable, "sonido");
assert.equal(fallaDeHallazgo(leer({...nueva, campo:"subtitulo", responsable:undefined})[0]).responsable, "escenas");
console.log("Juez del montaje: acepta evidencia por escena y retiene dictámenes incompletos o contradictorios.");
