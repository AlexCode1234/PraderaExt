/**
 * HU-1, HU-2, HU-6: cada publicación queda atada a marca (grupo de cuentas) y cuenta; el doble envío distingue cuentas
 * (bot + red + huella + cuenta, registro viejo sin cuenta = comodín) y un bot no puede publicar con la cuenta de otra marca.
 * `node test/unitarios-marcas-registro.mjs`
 */
import {test} from "node:test";
import {strict as a} from "node:assert";
import {createHash} from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {RevisionesPublicacion,archivoRevisiones,type ArchivoRevisiones} from "../src/runner/publicaciones";
import {yaPublicadaEn,marcaEliminadaEn,mismaCuenta,type Publicacion} from "../src/publicaciones";
import {cuentasDeMarcaEnRed,verificarCuentaDeMarca,type GrupoCuentas} from "../src/gruposCuentas";
import {marcaYCuenta} from "../webview/fichaPublicacion";
import {fichaHtml} from "../webview/publicaciones";
import {agruparPublicaciones} from "../webview/fichaPublicacion";
import {FlowRunner} from "../src/runner/engine";
import "./vscode-stub";

const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
const HASH=createHash("sha256").update("video-original").digest("hex");
const grupos:GrupoCuentas[]=[
  {id:"h",nombre:"TuCanal",cuentas:{linkedin:"li-h",instagram:"ig-h",meta:"meta-h"}},
  {id:"x",nombre:"Otra marca",cuentas:{linkedin:"li-x",instagram:"ig-x"}},
];
const SECRETO="SECRETO-NO-DEBE-SALIR";

function mundo(inicial:Publicacion[]=[]){
  let guardado=clone(inicial);
  const files=new Map<string,string>([["C:/media/video.mp4","video-original"]]);
  const io:ArchivoRevisiones={leer:async()=>clone(guardado),guardar:async x=>{guardado=clone(x);},hash:async p=>{a.ok(files.has(p),`archivo ${p}`);return createHash("sha256").update(files.get(p)!).digest("hex");},copiar:async(m,id,i)=>{const p=`C:/revisiones/${id}/${i}`;files.set(p,files.get(m.archivo)!);return p;},borrar:async()=>{}};
  return {r:new RevisionesPublicacion(io),get guardado(){return guardado;}};
}

/** Motor con dobles: LinkedIn por cuenta (el «subidor» registra cada envío) y cuentas de dos marcas. */
function motor(pub:RevisionesPublicacion,grupo:string|undefined,video="C:/media/video.mp4"){
  const bot:any={id:"homura",name:"Homura",publicacion:"directo",vars:{},grupoCuentas:grupo};
  const enviados:{cuenta:string;text:string}[]=[], pedidasLinkedIn:string[]=[], resueltas:string[]=[];
  const cuentas=[
    {id:"li-h",name:"Perfil Homura",service:"linkedin",ready:true,fields:{},secretsSet:{token:true}},
    {id:"li-x",name:"Perfil Otra",service:"linkedin",ready:true,fields:{},secretsSet:{token:true}},
    {id:"ig-h",name:"IG Homura",service:"instagram",ready:true,fields:{userId:"1",username:"homura"},secretsSet:{token:true}},
    {id:"ig-x",name:"IG Otra",service:"instagram",ready:true,fields:{userId:"2",username:"otra"},secretsSet:{token:true}},
  ];
  const linkedin=(id:string)=>{pedidasLinkedIn.push(id);const c=cuentas.find(x=>x.id===id)!;
    return {config:{linkedin:{author:"urn:li:person:"+id,nombre:c.name,accessToken:SECRETO,mode:"api"}},
      linkedinPublish:async(text:string)=>{enviados.push({cuenta:id,text});return {id:"post-"+id,url:"https://example.test/"+id,mensaje:"enviado"};}};};
  const accounts={list:async()=>clone(cuentas),get:(id:string)=>cuentas.find(x=>x.id===id),linkedin,resolve:async(ref:string)=>{resueltas.push(ref);throw new Error("el subidor no debía llamarse");}};
  const lin={id:"li",kind:"notify",channel:"linkedin",title:"Publicar en LinkedIn",message:"Texto de la pieza",video};
  const tpl={id:"plantilla",name:"Plantilla",steps:[lin]};
  const r:any=Object.create(FlowRunner.prototype);
  Object.assign(r,{storageDir:"C:/test",deps:{},store:{bot:()=>bot,resolveVars:async()=>({}),get gruposCuentas(){return grupos;}},tplOf:()=>tpl,publicaciones:pub,publicacionesReady:Promise.resolve(),cancelled:new Set(),out:{appendLine:()=>{}},guardarSitios:()=>{},env:()=>({storageDir:"C:/test"}),accounts,objetivosEjecutando:new Set(),respaldarPublicadas:async()=>{},
    // canal LinkedIn global (sin cuenta propia): un bot sin marca y sin cuenta en la tarjeta sale por aquí
    notifier:{config:{linkedin:{author:"urn:li:person:canal",nombre:"Canal"}},linkedinPublish:async(text:string)=>{enviados.push({cuenta:"canal",text});return {id:"post-canal",mensaje:"enviado"};}}});
  const ctx=()=>({vars:{},steps:{},trigger:{},publicacionRunId:"run-1",stack:["principal"]}) as any;
  return {r,bot,lin,enviados,pedidasLinkedIn,resueltas,exec:(step:any=lin)=>r.exec(bot,step,ctx())};
}

test("(a) la pieza sale con la cuenta de su marca; si el bot cambia de marca, no sale con las de la otra",async()=>{
  const m=mundo();await m.r.cargar();const w=motor(m.r,"h");
  await w.exec();
  const primera=m.r.lista()[0];
  a.equal(primera.estado,"publicada");a.equal(primera.cuentaId,"li-h");a.equal(primera.marcaId,"h");a.equal(primera.marcaNombre,"TuCanal");a.equal(primera.cuentaNombre,"Perfil Homura");
  // el bot pasa a la otra marca: la pieza se preparó para TuCanal y NO sale con las cuentas de la otra (seguridad #1): se rechaza antes de enviar
  w.bot.grupoCuentas="x";
  await a.rejects(w.r.publicarEnRed(primera.id,"linkedin"),/se preparó para la marca «TuCanal»; el bot ahora es de la marca «Otra marca»/);
  a.deepEqual(w.enviados.map(e=>e.cuenta),["li-h"]);
  a.equal(m.r.lista().filter(p=>p.red==="LinkedIn"&&p.estado==="publicada").length,1);
  // la ficha dice en qué cuenta salió
  const html=fichaHtml(agruparPublicaciones(m.r.lista())[0]);
  a.match(html,/TuCanal · Perfil Homura/);
});

test("(b) reenviar la misma pieza a la misma cuenta se rechaza, también tras eliminar su registro",async()=>{
  const m=mundo();await m.r.cargar();const w=motor(m.r,"h");
  await w.exec();const p=m.r.lista()[0];
  await a.rejects(w.r.publicarEnRed(p.id,"linkedin"),/ya se publicó en LinkedIn/);
  a.equal(w.enviados.length,1);
  a.equal(m.r.yaPublicada("homura","linkedin",HASH,"li-h"),true);a.equal(m.r.yaPublicada("homura","linkedin",HASH,"li-x"),false);
  // pieza de otro registro en la misma ficha (Instagram), para poder pedir LinkedIn después de eliminar
  await m.r.eliminar(p.id);
  a.deepEqual(m.r.marcas(),[{botId:"homura",red:"LinkedIn",hashes:[HASH],cuentaId:"li-h"}]);
  a.equal(m.r.yaPublicada("homura","linkedin",HASH,"li-h"),true);a.equal(m.r.yaPublicada("homura","linkedin",HASH,"li-x"),false);
  const marca=m.guardado.find(x=>x.eliminada)!;a.equal(marca.cuentaId,"li-h");a.equal(marca.marcaId,"h");
  // la nueva corrida directa a la misma cuenta choca con la marca de eliminada; a la otra cuenta, no
  await a.rejects(w.exec(),/ya se publicó en LinkedIn \(se eliminó su registro\)/);a.equal(w.enviados.length,1);
  w.bot.grupoCuentas="x";await w.exec();a.deepEqual(w.enviados.map(e=>e.cuenta),["li-h","li-x"]);
});

test("(c) un registro viejo sin cuenta sigue bloqueando cualquier cuenta de esa red para ese bot y video",async()=>{
  const viejo:Publicacion={id:"viejo",huella:"h",botId:"homura",bot:"Homura",runId:"r0",stepId:"principal/li",tarjeta:"Publicar",red:"LinkedIn",destino:"Perfil",texto:"t",carga:{},estado:"publicada",at:"2026-11-01T10:00:00Z",
    medios:[{campo:"video",archivo:"C:/revisiones/viejo/0.mp4",tipo:"video",hash:HASH}]};
  for(const cuenta of [undefined,"li-h","li-x",["li-x","otra"]]){
    a.equal(yaPublicadaEn([viejo],"homura","linkedin",HASH,cuenta),true);
    a.equal(marcaEliminadaEn([{...viejo,eliminada:true}],"homura","linkedin",HASH,cuenta),true);
  }
  a.equal(yaPublicadaEn([viejo],"otro-bot","linkedin",HASH,"li-x"),false);a.equal(yaPublicadaEn([viejo],"homura","instagram",HASH),false);
  a.equal(mismaCuenta({cuentaId:"li-h"},"li-x"),false);a.equal(mismaCuenta({cuentaId:"li-h"},undefined),true);a.equal(mismaCuenta({cuentaId:"li-h"},[]),true);
  const m=mundo([viejo]);await m.r.cargar();const w=motor(m.r,"x");
  await a.rejects(w.r.publicarEnRed("viejo","linkedin"),/ya se publicó en LinkedIn/);a.equal(w.enviados.length,0);
  // eliminado (marca sin cuenta) también bloquea la corrida nueva con marca
  await m.r.eliminar("viejo");await a.rejects(w.exec(),/se eliminó su registro/);a.equal(w.enviados.length,0);
});

test("(d) una tarjeta con la cuenta de otra marca se rechaza con motivo, sin llamar al subidor",async()=>{
  const m=mundo();await m.r.cargar();const w=motor(m.r,"h");
  // LinkedIn: la tarjeta nombra la cuenta de «Otra marca» (por id y por nombre visible)
  for(const account of ["li-x","Perfil Otra"]){
    await a.rejects(w.exec({...w.lin,account}),/nombra una cuenta de linkedin que no es de la marca «TuCanal»/);
  }
  a.equal(w.enviados.length,0);a.deepEqual(w.pedidasLinkedIn,[]);a.equal(m.r.lista().length,0);
  // la cuenta propia de la marca sí sale
  await w.exec({...w.lin,account:"li-h"});a.deepEqual(w.enviados.map(e=>e.cuenta),["li-h"]);
  // Instagram por conector: la cuenta ajena se rechaza antes de resolver credenciales o subir
  const ig={id:"ig",kind:"conn",op:"instagram.publicar_directo",title:"Reel",account:"ig-x",video:"C:/media/video.mp4",texto:"t",videoUrl:"https://example.test/v.mp4"};
  await a.rejects(w.exec(ig),/nombra una cuenta de instagram que no es de la marca «TuCanal»/);
  // Varias redes en una tarjeta: también la de Facebook, que antes no se sustituía por la de la marca
  const varias={...w.lin,redesVideo:{instagram:"r",tiktok:"t",facebook:"f",cuentaFacebook:"meta-x"}};
  await a.rejects(w.exec(varias),/nombra una cuenta de facebook que no es de la marca «TuCanal»/);
  a.deepEqual(w.resueltas,[]);a.equal(w.enviados.length,1);a.equal(m.r.lista().length,1);
  // bot sin marca: igual que antes (la tarjeta manda)
  const n=mundo();await n.r.cargar();const libre=motor(n.r,undefined);
  await libre.exec({...libre.lin,account:"li-x"});a.deepEqual(libre.enviados.map(e=>e.cuenta),["li-x"]);a.equal(n.r.lista()[0].marcaId,undefined);
  // piezas puras
  a.deepEqual(cuentasDeMarcaEnRed(grupos[0],"instagram"),["ig-h","meta-h"]);a.deepEqual(cuentasDeMarcaEnRed(grupos[1],"facebook"),[]);
  a.doesNotThrow(()=>verificarCuentaDeMarca(grupos[0],"instagram","meta-h","T"));a.doesNotThrow(()=>verificarCuentaDeMarca(grupos[0],"instagram",undefined,"T"));
  a.throws(()=>verificarCuentaDeMarca(grupos[0],"instagram","ig-x","T"),/«T» nombra una cuenta de instagram/);
});

test("(e) publicaciones.json en disco no guarda ningún campo de secreto: solo ids y nombres de cuenta y marca",async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"pradera-marcas-"));
  try{
    const video=path.join(dir,"pieza.mp4");fs.writeFileSync(video,"video-original");
    const pub=new RevisionesPublicacion(archivoRevisiones(path.join(dir,"publicaciones")));await pub.cargar();
    const w=motor(pub,"h",video);await w.exec();
    const texto=fs.readFileSync(path.join(dir,"publicaciones","publicaciones.json"),"utf8"), items=JSON.parse(texto) as Publicacion[];
    a.equal(items.length,1);a.equal(items[0].cuentaId,"li-h");a.equal(items[0].marcaId,"h");
    a.ok(!texto.includes(SECRETO),"el token de la cuenta no llega al registro");
    const claves:string[]=[];const recorrer=(x:unknown)=>{if(Array.isArray(x))x.forEach(recorrer);else if(x&&typeof x==="object")for(const [k,v] of Object.entries(x)){claves.push(k);recorrer(v);}};
    recorrer(items);
    a.deepEqual(claves.filter(k=>/token|secret|password|contrase|clave|api.?key|credencial/i.test(k)),[]);
    a.equal(marcaYCuenta(items[0]),"TuCanal · Perfil Homura");a.equal(marcaYCuenta({}),"");
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
