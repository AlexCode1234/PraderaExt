import {test} from "node:test";
import {strict as a} from "node:assert";
import {Accounts} from "../src/runner/accounts";
import {configurarRedes} from "../src/runner/configurarRedes";
import {ServidorHerramientas} from "../src/mcpPradera";
import {redesVideoApi} from "../src/runner/redesVideo";
import {cargaParaContinuar,publicacionIncompleta} from "../src/runner/continuarPublicacion";
import {verificarVideoRemoto} from "../src/runner/verificarVideoRemoto";
import {opService,CONN_WRITES} from "../src/services";
import {gestionarRedesHost} from "../src/runner/redesHost";
import {runConn} from "../src/runner/connectors";
import {FlowRunner} from "../src/runner/engine";
import {escrituraHerramientaMcp} from "../src/runner/mcp";

function cuentas(){const gs=new Map<string,unknown>(),sec=new Map<string,string>();return {gs,sec,accounts:new Accounts({globalState:{get:(k:string,d:unknown)=>gs.get(k)??d,update:async(k:string,v:unknown)=>void gs.set(k,v)},secrets:{get:async(k:string)=>sec.get(k)}} as never)};}
const ok=(body:unknown)=>new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});
test("preparar las cinco redes es idempotente y no las declara autorizadas",async()=>{
  const m=cuentas();const r=await m.accounts.prepararRedes();await m.accounts.prepararRedes();
  a.equal((await m.accounts.list()).length,5);a.ok(r.every(x=>!x.conectada));a.equal(m.sec.size,0);
  a.deepEqual(r.map(x=>x.red),["instagram","threads","tiktok","youtube","linkedin"]);
});
test("Instagram y Threads descubren identidad desde token sin ID previo; rechazan cambiar de usuario",async()=>{
  for(const red of ["instagram","threads"] as const){
    const request=(async()=>ok({id:"123456",user_id:"123456",username:"tucanal"})) as typeof fetch;
    const r=await redesVideoApi(red,"cuenta",{},{token:"ficticio"},{},{expand:p=>p,request}) as {userId:string};
    a.equal(r.userId,"123456");
    await a.rejects(redesVideoApi(red,"cuenta",{userId:"987654"},{token:"ficticio"},{},{expand:p=>p,request}),/otra cuenta/);
  }
});
test("TikTok verifica el creador sin inventar open_id ni exigir un ID imposible",async()=>{
  const request=(async()=>ok({data:{creator_username:"tucanal",creator_nickname:"Homura",privacy_level_options:["SELF_ONLY"]},error:{code:"ok"}})) as typeof fetch;
  const r=await redesVideoApi("tiktok","cuenta",{},{token:"ficticio"},{},{expand:p=>p,request}) as {username:string;id?:string};
  a.equal(r.username,"tucanal");a.equal(r.id,undefined);
  await a.rejects(redesVideoApi("tiktok","cuenta",{username:"otra"},{token:"ficticio"},{},{expand:p=>p,request}),/otra cuenta/);
});
test("MCP prepara y consulta redes sin acceso a claves ni servidor HTTP",async()=>{
  const m=cuentas(),srv=new ServidorHerramientas({secretos:async()=>[],redes:p=>configurarRedes(m.accounts,p)} as never);
  const s={uso:"chat" as const,permitidas:["configurar_redes"]};
  const r=await srv.llamar(s,"configurar_redes",{accion:"preparar",redes:["threads"]});
  a.equal(r.isError,undefined);a.equal((await m.accounts.list()).length,1);
  const bad=await srv.llamar(s,"configurar_redes",{accion:"publicar"});a.equal(bad.isError,true);
  a.equal((await m.accounts.list()).length,1);
});
test("continuar usa el ID anterior sin recrear el upload y conserva la cuenta aprobada",()=>{
  const c={op:"youtube.publicar",account:"propia",video:"archivo.mp4"};
  a.deepEqual(cargaParaContinuar(c,{id:"aB27x_REJm4",account:"ajena"}),{...c,op:"youtube.publicar_existente",video:"aB27x_REJm4"});
  a.equal(cargaParaContinuar({op:"tiktok.publicar"},{id:"v_pub:12345"}).op,"tiktok.estado");
  a.equal(cargaParaContinuar({op:"threads.publicar"},{id:"1234567"}).publicacion,"1234567");
  a.equal(cargaParaContinuar(c,{id:"https://ajeno.test"}),c);
  a.ok(publicacionIncompleta({publicado:false,id:"aB27x_REJm4"}));a.ok(publicacionIncompleta({estado:"parcial"}));a.equal(publicacionIncompleta({publicado:true}),undefined);
});
test("legacy Meta conserva su ruta y las nuevas operaciones están marcadas como escrituras",()=>{
  a.equal(opService("instagram.publicar"),"meta");a.equal(opService("instagram.publicar_directo"),"instagram");
  for(const op of ["threads.publicar","tiktok.publicar","instagram.publicar_directo","youtube.publicar_existente"])a.ok(CONN_WRITES.has(op));
});
test("una identidad cambiada después de revisar no llega al proveedor",async()=>{
  for(const red of ["instagram","threads","tiktok"] as const){
    const fields={userId:"222222",username:"otra"};
    const env={accounts:{resolve:async()=>({account:{id:"misma-local",name:"Homura",service:red,fields},secrets:{token:"falso"}})},expand:(p:string)=>p,log:()=>{}};
    await a.rejects(runConn({id:"x",kind:"conn",op:red==="instagram"?"instagram.publicar_directo":`${red}.publicar`,cuentaRevision:{userId:"111111",username:"tucanal"}} as never,env),/Cambió la identidad/);
  }
});
test("un token TikTok sin identidad probada no autoriza Direct Post",async()=>{
  const env={accounts:{resolve:async()=>({account:{id:"local",name:"Homura",service:"tiktok" as const,fields:{}},secrets:{token:"falso"}})},expand:(p:string)=>p,log:()=>{}};
  await a.rejects(runConn({id:"x",kind:"conn",op:"tiktok.publicar"} as never,env),/Primero pulsa Probar/);
});

test("TikTok conserva el open_id revisado aunque el username coincida",async()=>{
  const env={accounts:{resolve:async()=>({account:{id:"local",name:"Homura",service:"tiktok" as const,fields:{userId:"creador-nuevo",username:"tucanal"}},secrets:{token:"falso"}})},expand:(p:string)=>p,log:()=>{}};
  await a.rejects(runConn({id:"x",kind:"conn",op:"tiktok.publicar",cuentaRevision:{userId:"creador-revisado",username:"tucanal"}} as never,env),/identidad estable/);
});
test("un catálogo MCP fallido no se convierte en permiso de solo lectura ni queda cacheado",async()=>{
  const r:any=Object.create(FlowRunner.prototype);let fallo=true;
  r.mcp={listTools:async()=>{if(fallo)throw new Error("sin red");return [{name:"crear_app",writes:true}];}};
  await a.rejects(r.mcpToolWrites("meta-social","crear_app"),/No se ejecutó/);
  fallo=false;a.equal(await r.mcpToolWrites("meta-social","crear_app"),true);
  await a.rejects(r.mcpToolWrites("meta-social","inexistente"),/no aparece/);
});
test("la gestión Meta exige una señal explícita de lectura y conserva la marca destructiva",()=>{
  a.equal(escrituraHerramientaMcp(undefined,true),true);
  a.equal(escrituraHerramientaMcp({readOnlyHint:true},true),false);
  a.equal(escrituraHerramientaMcp({readOnlyHint:true,destructiveHint:true},true),true);
  a.equal(escrituraHerramientaMcp({readOnlyHint:false},true),true);
});

test("la tarjeta MCP directa consulta su catálogo y nunca escribe en la prueba aunque writes sea false",async()=>{
  const r:any=Object.create(FlowRunner.prototype);let llamadas=0,fallo=false;
  r.mcp={listTools:async()=>{if(fallo)throw new Error("desconectado");return [{name:"gestionar",writes:true},{name:"leer",writes:false}];},call:async()=>{llamadas++;return {text:"respuesta"};}};
  const step={id:"meta",kind:"mcp",server:"meta-social",tool:"gestionar",args:{},writes:false};
  const ctx={dry:true,vars:{},steps:{}};
  await r.execChecked({},step,ctx,false);a.equal(llamadas,0);
  await r.execChecked({},{...step,tool:"leer"},ctx,false);a.equal(llamadas,1);
  a.equal(r.flowWrites({steps:[step]}),true);
  await a.rejects(r.execChecked({},{...step,tool:"ausente"},ctx,false),/no aparece/);
  fallo=true;await a.rejects(r.execChecked({},step,ctx,false),/No se ejecutó/);a.equal(llamadas,1);
});
test("la URL del video debe servir los mismos bytes revisados antes de publicar",async()=>{
  const local=async function*(){yield Buffer.from("video revisado");};
  await verificarVideoRemoto("https://cdn.example.test/video.mp4","copia",{local,request:(async()=>new Response("video revisado")) as typeof fetch});
  await a.rejects(verificarVideoRemoto("https://cdn.example.test/video.mp4","copia",{local,request:(async()=>new Response("otro contenido")) as typeof fetch}),/distinto/);
});
test("preparar desde el host enlaza Homura y su MCP sin conceder acceso ni reemplazar elecciones",async()=>{
  const m=cuentas(),cfg:Record<string,unknown>={};let guardados=0;
  let tpl:any={id:"video-diario-tecnologia",name:"Homura",version:10,vars:{YT_CUENTA:{tipo:"texto",default:""}},steps:[{id:"li",kind:"notify",channel:"linkedin",message:"Texto real",video:"video.mp4"}]};
  const bots:any[]=[{id:"homura",template:{id:tpl.id},vars:{YT_CUENTA:"",IG_CUENTA:"mi-cuenta"}}];
  const store={template:()=>tpl,bots,upsertTemplate:async(t:any)=>{tpl=t;guardados++;},updateBot:async(p:any)=>Object.assign(bots[0],p)};
  const runner={mcp:{configs:()=>cfg,addServer:async(k:string,v:unknown)=>{cfg[k]=v;}}};
  await gestionarRedesHost({accounts:m.accounts,store,runner} as never,{accion:"preparar"});
  const yt=(await m.accounts.list()).find(x=>x.service==="youtube")!;
  a.equal(bots[0].vars.YT_CUENTA,yt.id);a.equal(bots[0].vars.IG_CUENTA,"mi-cuenta");a.equal(tpl.version,11);
  a.ok(JSON.stringify(cfg["meta-social"]).includes("codex-mcp-proxy.js"));a.equal(m.sec.size,0);
  await gestionarRedesHost({accounts:m.accounts,store,runner} as never,{accion:"preparar"});a.equal(guardados,1);a.equal(tpl.version,11);
});
