import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cumplirObjetivo, metaNueva, type ObjetivoDeps } from "../src/agent/objetivo";
import { escaleraAutomaticaGoal } from "../src/agent/objetivoRutas";
import type { FlowTemplate, GoalModeloRef } from "../src/types";

const catalogo = ["gpt-2-astra","gpt-2-sol","gpt-2-luna","gpt-1.6-sol","gpt-1.6-terra","gpt-1.6-luna","gpt-5.5"].map(id=>({ id,origin:"programa" }));
for (const permiso of [false,true]) {
  test("Bruno recibe planes sin hitos con autorización de escalado " + permiso, async () => {
    const goal = metaNueva({ text:"Leer tendencias", maxVueltas:10, motorOrigen:"codex", modeloOrigen:"gpt-2-luna",
      politicas:{escalarAutomatico:permiso} });
    const rutas: string[] = [], prompts: string[] = [];
    let ejecuciones = 0;
    const deps = {
      contrato: async () => "", secretos: () => [], guardar: () => {}, cancelarEjecucion: () => {},
      escaladasDisponibles: () => escaleraAutomaticaGoal("codex","gpt-2-luna",catalogo),
      plantillaActual: () => undefined, siguienteVersion: () => 1, dormir: async () => {},
      ejecutar: () => { ejecuciones++; throw new Error("Un plan sin hitos no tiene flujo"); },
      preguntar: async (_s: string,p: string,_signal: AbortSignal,ruta?: GoalModeloRef) => {
        assert(!ruta || ruta.connection === "codex");
        rutas.push(ruta?.model ?? "gpt-2-luna");
        prompts.push(p);
        return '```objetivo\n{"estado":"plan","motivo":"plan sin hitos"}\n```';
      },
    } as unknown as ObjetivoDeps;
    const g = await cumplirObjetivo({botId:"bruno-unit-escalado",goal},deps);
    assert.equal(g.estado,"imposible");
    assert.equal(ejecuciones,0);
    const superiores = permiso ? ["gpt-1.6-terra","gpt-2-sol","gpt-2-astra"] : [];
    assert.deepEqual(rutas,["gpt-2-luna","gpt-2-luna","gpt-2-luna",...superiores]);
    assert.match(prompts[1],/Corrige una vez/i);
    assert.match(prompts[2],/cambia de estrategia/i);
  });
}

test("cambiar solo la música posterior no reintenta la misma lectura; cambiar la fuente sí", async () => {
  const flow = (url:string, musica:string) => ({schema:"pradera.flow/1",id:"ejemplo",version:1,name:"Prueba",steps:[
    {id:"t",kind:"trigger",title:"A mano",trigger:"manual"},
    {id:"lectura",kind:"http",title:"Leer datos",method:"GET",url},
    {id:"m",kind:"logic",title:"Música",op:"set",value:musica,saveAs:"tema"},
  ]});
  const planes = [flow("https://ejemplo.test/a","piano"),flow("https://ejemplo.test/a","bajo"),flow("https://ejemplo.test/b","bajo")];
  let plantilla: FlowTemplate | undefined;
  const ejecutadas: string[] = [];
  let turno=0;
  const fence = (tipo:string,d:unknown) => "```"+tipo+"\n"+JSON.stringify(d)+"\n```";
  const deps = {contrato:async()=>"",secretos:()=>[],guardar:()=>{},cancelarEjecucion:()=>{},
    preguntar:async()=> turno<planes.length ? fence("objetivo",{estado:"seguir",motivo:"Leer los datos"})+"\n"+fence("flow",planes[turno++]) : fence("objetivo",{estado:"cumplido",motivo:"Terminado",evidencia:"Fuente B leída"}),
    guardarPlantilla:async (fl:FlowTemplate)=>{plantilla=fl;}, plantillaActual:()=>plantilla, siguienteVersion:()=>1,
    codigoSinAprobar:()=>[], pedirAprobacion:async()=>true, dormir:async()=>{},
    ejecutar:async()=>{const tarjeta=plantilla!.steps![1] as {url:string};ejecutadas.push(tarjeta.url);
      const ok=tarjeta.url.endsWith("/b");return {id:"lectura",ok,ms:1,steps:[{id:"lectura",kind:"http",title:"Leer datos",status:ok?"ok":"error",error:ok?undefined:"Falta el recurso"}]};},
  } as unknown as ObjetivoDeps;
  const goal=metaNueva({text:"Leer datos",modo:"autonomo",maxVueltas:6});
  const g=await cumplirObjetivo({botId:"bruno-ruta",goal},deps);
  assert.deepEqual(ejecutadas,["https://ejemplo.test/a","https://ejemplo.test/b"]);
  assert.ok(g.vueltas.some(v=>v.veredicto==="repetido"));
  assert.equal(g.estado,"cumplido");
});
