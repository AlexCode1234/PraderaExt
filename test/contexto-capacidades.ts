import { test } from "node:test";
import { strict as assert } from "node:assert";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { consultarCapacidades, skillsParaPaso, type CatalogoCapacidades } from "../src/agent/contextoCapacidades";
import { loadSkills, matchSkills, parseSkill } from "../src/agent/skills";
import { parseReply, validateFlow } from "../src/agent/contract";
import { prepareContract } from "../src/agent/chatPanel";
import { cumplirObjetivo, metaNueva, type ObjetivoDeps } from "../src/agent/objetivo";
import { ServidorHerramientas } from "../src/mcpPradera";

const recetas = [
  parseSkill("manga", "---\nname: Manga\ndescription: Componer viñetas\ntriggers: manga\n---\nVIÑETAS", "pradera"),
  parseSkill("musica", "---\nname: Música\ndescription: Componer banda sonora\ntriggers: musica\n---\nSONIDO", "pradera"),
];
let conexiones = 0;
const catalogo: CatalogoCapacidades = {
  skills: async () => recetas,
  servidores: () => [{ nombre:"audio", descripcion:"Generación musical" },{nombre:"privado"}],
  herramientas: async () => { conexiones++; return [{name:"componer",description:"Crea música",inputSchema:{type:"object",properties:{prompt:{type:"string"}}}}]; },
};

test("descubrir recetas y servidores no conecta MCP ni carga cuerpos", async () => {
  conexiones = 0;
  const r = JSON.parse(await consultarCapacidades(catalogo,{consulta:"manga"},["audio"]));
  assert.deepEqual(r.skills.map((s: {id:string}) => s.id),["manga"]);
  assert.deepEqual(r.servidores.map((s: {nombre:string}) => s.nombre),["audio"]);
  assert.equal(conexiones,0);
  assert.equal(JSON.stringify(r).includes("VIÑETAS"),false);
});
test("esquema solo al seleccionar servidor y herramienta habilitados", async () => {
  const index = JSON.parse(await consultarCapacidades(catalogo,{servidor:"audio"},["audio"]));
  assert.equal(index.herramientas[0].entrada,undefined);
  const tool = JSON.parse(await consultarCapacidades(catalogo,{servidor:"audio",herramienta:"componer"},["audio"]));
  assert.equal(tool.herramientas[0].entrada.properties.prompt.type,"string");
  const antes = conexiones;
  await assert.rejects(consultarCapacidades(catalogo,{servidor:"privado"},["audio"]),/habilitado/);
  assert.equal(conexiones,antes);
});
test("la etapa actual desplaza recetas anteriores y respeta el presupuesto", () => {
  assert.deepEqual(skillsParaPaso(recetas,"musica","manga").map(s=>s.id),["musica"]);
  assert.equal(skillsParaPaso(recetas,"manga","",3)[0].body,"VIÑ");
  const ia = parseSkill("ia","---\nname: IA\ntriggers: ia\n---\nreceta","usuario");
  assert.deepEqual(matchSkills([ia],"historia"),[]);
});
test("carpetas SKILL.md, YAML multilínea y overrides conservan las recetas existentes", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"pradera-skills-"));
  try {
    const builtin=path.join(root,"builtin"), user=path.join(root,"user");
    await fs.mkdir(builtin); await fs.mkdir(path.join(user,"manga","references"),{recursive:true});
    await fs.writeFile(path.join(builtin,"manga.md"),"anterior");
    await fs.writeFile(path.join(user,"manga","SKILL.md"),"---\nname: manga\ndescription: >\n  Diseñar viñetas\n  con personajes\n---\nReceta propia");
    await fs.writeFile(path.join(user,"manga","references","canon.md"),"Una capa roja.");
    const skills=await loadSkills(builtin,user);
    assert.equal(skills.length,1); assert.equal(skills[0].source,"usuario");
    assert.match(skills[0].description,/viñetas con personajes/);
    const d={...catalogo,skills:async()=>skills};
    const r=JSON.parse(await consultarCapacidades(d,{skill:"manga",recurso:"references/canon.md"},[]));
    assert.equal(r.contenido,"Una capa roja.");
    await fs.writeFile(path.join(user,"externo.md"),"externo");
    await assert.rejects(consultarCapacidades(d,{skill:"manga",recurso:"../externo.md"},[]),/pertenecer/);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
test("contrato normal omite catálogo MCP completo y solo trae recetas pertinentes", async () => {
  const contrato = await prepareContract({
    runner:{mcp:{configs:()=>({audio:{}}),listTools:()=>{throw Error("No debe conectar");}}},
    skillsBuiltin:path.resolve("skills"), skillsUser:"__sin_skills__",
    store:{praderas:[],latestTemplates:[],bots:[]},db:{facts:()=>[],context:()=>({})},
  } as never,"Dirigir la música de fondo",["audio"],"",true);
  assert.match(contrato,/consultar_capacidades/);
  assert.equal(contrato.includes("## Skills (recetas probadas). Índice"),false);
  assert.equal(contrato.includes("Novela, capítulos y continuidad narrativa"),false);
});
test("el objetivo consulta capacidades y continúa sin consumir una vuelta de ejecución", async () => {
  let turno=0, consultas=0;
  const goal=metaNueva({text:"Preparar una novela",maxVueltas:1});
  const deps={contrato:async()=>"",secretos:()=>[],guardar:()=>{},cancelarEjecucion:()=>{},dormir:async()=>{},plantillaActual:()=>undefined,
    capacidad:async()=>{consultas++;return "Referencia de novela cargada";},
    preguntar:async(system:string)=>{
      if (!turno++) return '```capacidad\n{"skill":"novela-serial"}\n```';
      assert.match(system,/Referencia de novela cargada/);
      return '```objetivo\n{"estado":"imposible","motivo":"Prueba terminada","falta":"Entrada del editor"}\n```';
    }} as unknown as ObjetivoDeps;
  const result=await cumplirObjetivo({botId:"capacidad-unit",goal},deps);
  assert.equal(consultas,1);assert.equal(result.llamadas,2);assert.equal(result.vueltas.length,1);
});
test("parser y plantilla creativa mantienen el contrato real de Pradera", async () => {
  assert.deepEqual(parseReply('```capacidad\n{"consulta":"manga","skill":"manga-narrativa"}\n```').capacidad,{consulta:"manga",skill:"manga-narrativa"});
  const flow=JSON.parse(await fs.readFile("templates/historia-por-etapas.flow.json","utf8"));
  assert.equal(validateFlow(flow),null);
});
test("la herramienta nativa respeta perfil y servidores de la sesión sin abrir un socket", async () => {
  const srv = new ServidorHerramientas({secretos:async()=>[], capacidades:(p,s)=>consultarCapacidades(catalogo,p,s.servidores ?? [])} as never);
  const sesion = {uso:"objetivo" as const, permitidas:["consultar_capacidades"], servidores:["audio"]};
  const ok = await srv.llamar(sesion,"consultar_capacidades",{servidor:"audio",herramienta:"componer"});
  assert.equal(ok.isError,undefined);
  assert.match(ok.content[0].text,/componer/);
  const denied = await srv.llamar({...sesion,permitidas:[]},"consultar_capacidades",{consulta:"manga"});
  assert.equal(denied.isError,true);
  const scope = await srv.llamar(sesion,"consultar_capacidades",{servidor:"privado"});
  assert.equal(scope.isError,true);
});
test("detener aborta una consulta MCP que no responde", async () => {
  const ac = new AbortController();
  const pending = consultarCapacidades({...catalogo,herramientas:()=>new Promise(()=>{})},{servidor:"audio"},["audio"],ac.signal);
  ac.abort();
  await assert.rejects(pending,/cancelada/);
});
