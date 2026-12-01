import { test } from "node:test";
import { strict as assert } from "node:assert";
import { selectorVocesMultiples, selectorNombreVoz } from "../webview/voz";
import { opcionesArchivoAudio } from "../webview/audioRecursos";
import { camposAgrupados } from "../webview/camposAgrupados";
import type { Connection, Step } from "../src/types";
import { CARDS } from "../src/catalog";
import { planDelDia, aplicarPlanDia } from "../src/runner/rotacion";
import { historiaSegura } from "../src/runner/director";
import { catalogo } from "../src/runner/guion";

const conn = {id:"mi-cuenta",name:"ElevenLabs del estudio",kind:"elevenlabs",voices:[{id:"idA",name:"Voz Alba"},{id:"idB",name:"Voz Bruno"}]} as Connection;
test("seleccionar varias voces conserva IDs y muestra cuenta y nombres", () => {
  const html = selectorVocesMultiples(conn,"idA,idB",'data-ft="voiceNames" data-f="voces"');
  assert.match(html,/multiple/); assert.match(html,/ElevenLabs del estudio/);
  assert.match(html,/value="idA" selected>Voz Alba/);
  assert.match(html,/value="idB" selected>Voz Bruno/);
  assert.match(selectorNombreVoz(conn,"idA","",""),/ID de voz seleccionado <code>idA/);
});
test("los audios se ofrecen desde generadores previos y descargas, con origen y alias reales", () => {
  const steps = [{id:"s1",kind:"sound",op:"buscar",title:"Buscar"},{id:"s2",kind:"eleven",op:"musica",saveAs:"tema",title:"Mi música"},{id:"s3",kind:"sound",op:"descargar",title:"Campana"},{id:"s4",kind:"eleven",op:"musica",title:"Futura"}] as Step[];
  assert.deepEqual(opcionesArchivoAudio(steps,3),[{referencia:"{{steps.tema.archivo}}",nombre:"Mi música · ElevenLabs"},{referencia:"{{steps.s3.archivo}}",nombre:"Campana · Openverse"}]);
});
test("el formulario grande mantiene cada campo y recuerda grupos plegados", () => {
  const fields = CARDS.find(c=>c.kind==="video")!.fields;
  const html = camposAgrupados(fields,f=>`<label data-campo="${f.key}">${f.label}</label>`,{"Conexiones":false});
  assert.match(html,/<details class="fm-section"/);
  for (const f of fields) assert.equal(html.split(`data-campo="${f.key}"`).length,2);
  assert.match(html,/Voz y sonido/);
});
test("las voces elegidas llegan al guion con la cuenta que las aporta", () => {
  const cat=catalogo();
  const plan=planDelDia({fecha:"2026-11-18",voces:"idA,idB",conexionVoces:"mi-cuenta",cat});
  const historia=historiaSegura({premisa:"Dos amigos descubren una ciudad invisible."},cat);
  const r=aplicarPlanDia(historia.guion,plan,cat);
  assert.equal(r.guion.historia!.personajes[0].voz!.voz,"idA");
  assert.equal(r.guion.historia!.personajes[0].voz!.conexion,"mi-cuenta");
  assert.equal(r.guion.historia!.personajes[1].voz!.voz,"idB");
  assert.equal(r.guion.historia!.personajes[1].voz!.conexion,"mi-cuenta");
});
