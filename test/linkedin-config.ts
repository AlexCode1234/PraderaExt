import {test} from "node:test";
import {strict as assert} from "node:assert";
import {urlAutorizarLinkedIn,validarAppLinkedIn,codigoRetornoLinkedIn,canjearLinkedIn,identidadLinkedIn,LI_REDIRECT} from "../src/runner/linkedinOAuth";
import {pedidoCanalLinkedIn} from "../src/runner/linkedinConfig";
import {parseReply} from "../src/agent/contract";
import {Notifier} from "../src/runner/notify";
import {canalLinkedInHost} from "../src/agent/canalLinkedInHost";
import {ServidorHerramientas} from "../src/mcpPradera";
import {loadSkills,matchSkills} from "../src/agent/skills";
import * as path from "node:path";
import {prompts,EventEmitter} from "./vscode-stub";
import {GoalManager} from "../src/agent/objetivoHost";

const app={clientId:"pradera-demo",redirectUri:LI_REDIRECT};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
test("la autorización solo lleva datos públicos, retorno local y permisos necesarios",()=>{
  const u=new URL(urlAutorizarLinkedIn(app,"estado-aleatorio"));
  assert.equal(u.origin,"https://www.linkedin.com");
  assert.equal(u.searchParams.get("redirect_uri"),LI_REDIRECT);
  assert.equal(u.searchParams.get("scope"),"openid profile w_member_social");
  assert.equal(u.searchParams.get("state"),"estado-aleatorio");
  assert.equal(u.searchParams.has("client_secret"),false);
  for(const redirectUri of ["https://evil.test/callback","http://127.0.0.1.evil.test:8766/pradera/linkedin/callback",LI_REDIRECT+"?token=x",LI_REDIRECT+"#x","http://user@127.0.0.1:8766/pradera/linkedin/callback","http://127.0.0.1:8766/otra"])
    assert.throws(()=>validarAppLinkedIn({...app,redirectUri}));
});
test("el retorno rechaza state ajeno, duplicados y autorización denegada sin repetir secretos",()=>{
  assert.equal(codigoRetornoLinkedIn(new URL(LI_REDIRECT+"?state=uno&code=abc"),"uno"),"abc");
  for(const q of ["state=otro&code=abc","state=uno&state=otro&code=abc","state=uno&code=a&code=b","state=uno&error=access_denied&error_description=secreto-falso"])
    assert.throws(()=>codigoRetornoLinkedIn(new URL(LI_REDIRECT+"?"+q),"uno"),e=>e instanceof Error && !e.message.includes("secreto-falso"));
});
test("canje y autor usan exclusivamente LinkedIn con fetch doble, sin sockets ni publicación",async()=>{
  const calls:Array<{url:string;init?:RequestInit}>=[];
  const fake=(async(u:unknown,init?:RequestInit)=>{calls.push({url:String(u),init});return calls.length===1?response({access_token:"token-ficticio",expires_in:3600,scope:"openid,profile,w_member_social"}):response({sub:"mi-id",name:"Perfil de prueba"});}) as typeof fetch;
  const r=await canjearLinkedIn(app,"clave-ficticia","codigo-ficticio",fake,1000);
  assert.equal(r.author,"urn:li:person:mi-id");assert.equal(r.expiresAt,3601000);
  assert.deepEqual(calls.map(x=>x.url),["https://www.linkedin.com/oauth/v2/accessToken","https://api.linkedin.com/v2/userinfo"]);
  assert.equal(calls[0].init?.redirect,"error");
  assert.equal(new URLSearchParams(String(calls[0].init?.body)).get("client_secret"),"clave-ficticia");
  assert.ok(!JSON.stringify(r).includes("clave-ficticia"));
});
test("sin permiso de publicar o identidad válida no se produce una conexión",async()=>{
  const denied=(async()=>response({access_token:"token-ficticio",expires_in:3600,scope:"openid profile"})) as typeof fetch;
  await assert.rejects(canjearLinkedIn(app,"clave-ficticia","codigo-ficticio",denied),/Share on LinkedIn/);
  const invalid=(async()=>response({sub:"https://evil.test"})) as typeof fetch;
  await assert.rejects(identidadLinkedIn("token-ficticio",invalid),/identificador/);
  const err=(async()=>response({message:"clave-ficticia codigo-ficticio"},400)) as typeof fetch;
  await assert.rejects(canjearLinkedIn(app,"clave-ficticia","codigo-ficticio",err),e=>e instanceof Error&&!/clave-ficticia|codigo-ficticio/.test(e.message));
});
test("cancelar durante el canje impide obtener y guardar una identidad tardía",async()=>{
  const ac=new AbortController();let calls=0;
  const fake=(async(_u:unknown,o?:RequestInit)=>{calls++;ac.abort();assert.ok(o?.signal?.aborted);return response({access_token:"token-ficticio",expires_in:3600,scope:"openid profile w_member_social"});}) as typeof fetch;
  await assert.rejects(canjearLinkedIn(app,"clave-ficticia","codigo-ficticio",fake,1000,ac.signal));
  assert.equal(calls,1);
});
test("MCP y bloques rechazan secretos y comparten datos públicos de configuración",async()=>{
  const p=pedidoCanalLinkedIn({accion:"preparar",clientId:"pradera-demo"});
  assert.deepEqual(parseReply('```linkedin\n'+JSON.stringify(p)+'\n```').linkedin,p);
  assert.equal(parseReply('```linkedin\n{"accion":"preparar","token":"secreto-falso"}\n```').linkedin,undefined);
  let called=0;
  const srv=new ServidorHerramientas({secretos:async()=>[],canalLinkedIn:async(q:unknown)=>{called++;return JSON.stringify(q);}} as never);
  const se={uso:"chat",permitidas:["configurar_linkedin"]} as never;
  const ok=await srv.llamar(se,"configurar_linkedin",p);
  assert.equal(ok.isError,undefined);assert.equal(called,1);
  assert.equal((await srv.llamar(se,"configurar_linkedin",{...p,token:"secreto-falso"})).isError,true);
  assert.equal(called,1);
  const denied=await canalLinkedInHost({} as never,p,false);
  assert.match(denied,/no permite/);
});
test("preparar conserva otros canales y el diagnóstico nunca revela credenciales",async()=>{
  const gs=new Map<string,unknown>([["channels",{email:{host:"smtp.test",user:"persona"}}]]), sec=new Map<string,string>([["pradera:channel:linkedin:clientSecret","clave-ficticia"]]);
  const ctx={globalState:{get:(k:string,d:unknown)=>gs.get(k)??d,update:async(k:string,v:unknown)=>void gs.set(k,v)},secrets:{get:async(k:string)=>sec.get(k),store:async(k:string,v:string)=>void sec.set(k,v),delete:async(k:string)=>void sec.delete(k)}};
  const n=new Notifier(ctx as never);await n.prepararLinkedIn(app);
  assert.equal(n.config.email?.host,"smtp.test");assert.equal(n.config.linkedin?.clientId,"pradera-demo");
  assert.equal((await n.info()).linkedinReady,false);
  const state=await n.estadoLinkedIn();assert.ok(!state.includes("clave-ficticia"));assert.match(state,/claveAppGuardada/);
  await n.save({...n.config,linkedin:{...n.config.linkedin!,author:"urn:li:person:mi-id",expiresAt:1}});
  sec.set("pradera:channel:linkedin","token-ficticio");
  assert.equal((await n.info()).linkedinReady,false);
  await n.desconectarLinkedIn();
  assert.equal(sec.has("pradera:channel:linkedin"),false);assert.equal(sec.has("pradera:channel:linkedin:clientSecret"),false);
  assert.equal(n.config.email?.host,"smtp.test");assert.equal(n.config.linkedin?.author,undefined);
});
test("la skill de conexión se descubre y se carga para el pedido real",async()=>{
  const skills=await loadSkills(path.join(process.cwd(),"skills"),path.join(process.cwd(),"node_modules/.cache/no-skills"));
  const matches=matchSkills(skills,"Necesito configurar el conector LinkedIn y conectar mi cuenta.");
  assert.ok(matches.some(s=>s.id==="configurar-linkedin"));
  const skill=skills.find(s=>s.id==="configurar-linkedin")!;
  assert.match(skill.body,/configurar_linkedin/);assert.match(skill.body,/retoma/);
});
test("Probar del canal conserva el token manual y solo realiza lecturas sin publicarlo",async()=>{
  const original=globalThis.fetch, calls:Array<{url:string;method?:string}>=[];
  const gs=new Map<string,unknown>([["channels",{linkedin:{mode:"api",author:"urn:li:person:persona"}}]]);
  const sec=new Map<string,string>([["pradera:channel:linkedin","token-ficticio"]]);
  const ctx={globalState:{get:(k:string,d:unknown)=>gs.get(k)??d,update:async(k:string,v:unknown)=>void gs.set(k,v)},secrets:{get:async(k:string)=>sec.get(k)}};
  globalThis.fetch=(async(u:unknown,o?:RequestInit)=>{calls.push({url:String(u),method:o?.method});return String(u).includes("userinfo") ? response({sub:"persona",name:"Perfil de prueba"}) : response({},404);}) as typeof fetch;
  try {
    const n=new Notifier(ctx as never);
    assert.equal((await n.info()).linkedinReady,true);
    const r=await n.linkedinProbar();assert.match(r,/No se publicó nada/);assert.ok(!r.includes("token-ficticio"));
    assert.equal(calls.length,2);assert.ok(calls.every(c=>c.method===undefined || c.method==="GET"));
    assert.equal(sec.get("pradera:channel:linkedin"),"token-ficticio");
  } finally {globalThis.fetch=original;}
});
test("desconectar durante SecretStorage espera al commit y no restaura credenciales tarde",async()=>{
  let grant!: (g:Awaited<ReturnType<typeof canjearLinkedIn>>)=>void;
  const resultado=new Promise<Awaited<ReturnType<typeof canjearLinkedIn>>>(r=>{grant=r;});
  let entered!:()=>void,release!:()=>void;
  const started=new Promise<void>(r=>{entered=r;}),hold=new Promise<void>(r=>{release=r;});
  const gs=new Map<string,unknown>([["channels",{linkedin:{mode:"api",clientId:app.clientId,redirectUri:LI_REDIRECT}}]]);
  const sec=new Map<string,string>([["pradera:channel:linkedin:clientSecret","clave-ficticia"]]);
  const ctx={globalState:{get:(k:string,d:unknown)=>gs.get(k)??d,update:async(k:string,v:unknown)=>void gs.set(k,v)},secrets:{get:async(k:string)=>sec.get(k),store:async(k:string,v:string)=>{if(k==="pradera:channel:linkedin"){entered();await hold;}sec.set(k,v);},delete:async(k:string)=>void sec.delete(k)}};
  const start=(async()=>({url:"https://www.linkedin.com/oauth/v2/authorization",resultado,cancelar:()=>{}})) as typeof import("../src/runner/linkedinOAuth").iniciarLinkedIn;
  const n=new Notifier(ctx as never,start);
  await n.conectarLinkedIn();
  grant({token:"token-ficticio",author:"urn:li:person:persona",expiresAt:Date.now()+3600000,scopes:["w_member_social"]});
  await started;
  const disconnected=n.desconectarLinkedIn();
  assert.equal((await n.info()).linkedinReady,false);
  release();await disconnected;
  assert.equal(sec.has("pradera:channel:linkedin"),false);assert.equal(sec.has("pradera:channel:linkedin:clientSecret"),false);
  assert.equal(n.config.linkedin?.author,undefined);assert.equal(gs.get("pradera:channel:linkedin:savedAt"),undefined);
});
test("desconectar mientras se pide una clave impide guardarla o iniciar OAuth después",async()=>{
  const anterior=prompts.input;
  try {
    for(const modo of ["oauth","token"]){
      let entered!:()=>void,release!:(v:string)=>void;
      const started=new Promise<void>(r=>{entered=r;}),answer=new Promise<string>(r=>{release=r;});
      prompts.input=()=>{entered();return answer as unknown as string;};
      const gs=new Map<string,unknown>([["channels",{linkedin:{mode:"api",clientId:app.clientId,redirectUri:LI_REDIRECT}}]]),sec=new Map<string,string>();
      const ctx={globalState:{get:(k:string,d:unknown)=>gs.get(k)??d,update:async(k:string,v:unknown)=>void gs.set(k,v)},secrets:{get:async(k:string)=>sec.get(k),store:async(k:string,v:string)=>void sec.set(k,v),delete:async(k:string)=>void sec.delete(k)}};
      let inicios=0;
      const iniciar=(async()=>{inicios++;throw new Error("OAuth no debe abrirse después de desconectar");}) as typeof import("../src/runner/linkedinOAuth").iniciarLinkedIn;
      const n=new Notifier(ctx as never,iniciar);
      const pending=modo==="oauth" ? n.conectarLinkedIn() : n.askSecret("linkedin");
      await started;await n.desconectarLinkedIn();release("clave-ficticia");await pending;
      assert.equal(inicios,0);assert.equal(sec.size,0);assert.equal((await n.info()).linkedinReady,false);
    }
  } finally {prompts.input=anterior;}
});
test("el objetivo que espera LinkedIn retoma al conectarse la API, sin sondear cuentas ajenas",async()=>{
  const cambios=new EventEmitter<void>();let listo=false,modo="api",retomas=0,sondeos=0;
  const b={id:"espera-linkedin-pura",goal:{estado:"esperando",esperaTipo:"cuenta",necesidad:{tipo:"cuenta",servicio:"linkedin"}}};
  const manager=new GoalManager({store:{bots:[b]},conns:{onChange:()=>{},detect:async()=>{sondeos++;return[];}},notifier:{onChange:cambios.event,info:async()=>({linkedinReady:listo,linkedin:{mode:modo}})}} as never);
  (manager as unknown as {correr:()=>Promise<void>}).correr=async()=>{retomas++;};
  assert.equal(await manager.cuentaLista("linkedin"),false);
  listo=true;modo="webhook";assert.equal(await manager.cuentaLista("linkedin"),false);
  modo="api";cambios.fire();await new Promise<void>(r=>setImmediate(r));
  assert.equal(retomas,1);assert.equal(sondeos,0);
});
