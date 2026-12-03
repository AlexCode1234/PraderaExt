import {test} from "node:test";
import {strict as a} from "node:assert";
import {createHash} from "node:crypto";
import {RevisionesPublicacion,RevisionPendiente,nombreCopiaPublicacion,archivoRevisiones,type ArchivoRevisiones} from "../src/runner/publicaciones";
import {estadoDeRed,yaPublicadaEn,marcaEliminadaEn,esIdPublicacion,textoPublicarEn,puedeEliminar,textoEliminar,NOMBRES_REDES_VIDEO,modoPublicacion,esPublicacion,revisionAntesDePublicar,redDeTarjeta,redesDePlantilla,destinosBot,destinoApagado,destinosEfectivos,apagarDestinosDeFabrica,destinosDeBotNuevo,sinRedesActivas,sinRedesApagadas,type BorradorPublicacion,type Publicacion} from "../src/publicaciones";
import {piezaHtml,sincronizarAudioRevision} from "../webview/publicaciones";
import {FlowRunner} from "../src/runner/engine";
import {fallasDeAjustes} from "../src/runner/notasJuez";
import {conflictoDeMarca,textoDeCanal} from "../src/publicaciones";
import {clasificarSalida,cumplirObjetivo,metaNueva} from "../src/agent/objetivo";
import {externos,portapapeles,config as ajustes} from "./vscode-stub";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
function mundo(inicial:Publicacion[]=[]){
  let guardado=clone(inicial), saves=0;
  const files=new Map<string,string>([["C:/media/video.mp4","video-original"],["C:/media/foto.png","imagen-original"]]);
  const borrados:{id:string;archivos:string[];carpeta:boolean}[]=[];
  const io:ArchivoRevisiones={borrar:async(id,archivos,carpeta)=>{borrados.push({id,archivos,carpeta});},leer:async()=>clone(guardado),guardar:async x=>{guardado=clone(x);saves++;},hash:async p=>{a.ok(files.has(p),`archivo ${p}`);return createHash("sha256").update(files.get(p)!).digest("hex");},copiar:async(m,id,i)=>{const p=`C:/revisiones/${id}/${i}`;files.set(p,files.get(m.archivo)!);return p;}};
  const r=new RevisionesPublicacion(io);
  return {r,files,io,borrados,get guardado(){return guardado;},get saves(){return saves;}};
}
const borrador=(x:Partial<BorradorPublicacion>={}):BorradorPublicacion=>({botId:"homura",bot:"Homura",runId:"ejecucion-1",stepId:"publicar",tarjeta:"Publicar la pieza",red:"LinkedIn",destino:"Perfil propio",texto:"Post completo\ncon enlace https://example.test",carga:{message:"Post completo\ncon enlace https://example.test",video:"C:/media/video.mp4",author:"urn:li:person:propio"},medios:[{campo:"video",archivo:"C:/media/video.mp4",tipo:"video"}],...x});
async function pendiente(m:ReturnType<typeof mundo>,b=borrador()){await a.rejects(m.r.preparar(b),RevisionPendiente);return m.r.lista().at(-1)!;}
async function aprobar(m:ReturnType<typeof mundo>,b=borrador()){const p=await pendiente(m,b);await m.r.vincular(p.id,true,"punto-1");await m.r.decidir(p.id,true);return p;}
test("por defecto revisa; solo directo explícito omite la revisión y solo se identifican publicaciones",()=>{
  a.equal(modoPublicacion(undefined),"revision");a.equal(modoPublicacion("otro"),"revision");a.equal(modoPublicacion("directo"),"directo");
  a.equal(esPublicacion({kind:"notify",channel:"linkedin"} as any),true);a.equal(esPublicacion({kind:"notify",channel:"email"} as any),false);
  a.equal(esPublicacion({kind:"conn",op:"instagram.publicar"} as any),true);a.equal(esPublicacion({kind:"conn",op:"facebook.comentarios"} as any),false);
  const steps:any[]=[{id:"a",kind:"logic",op:"approve"},{id:"b",kind:"notify",channel:"linkedin"}];
  a.equal(revisionAntesDePublicar(steps,"a"),true);steps[0].else="rechazada";a.equal(revisionAntesDePublicar(steps,"a"),false);
  a.equal(revisionAntesDePublicar([{id:"a2",kind:"logic",op:"approve",then:"p1",else:"r1"}] as any,"a2","video-diario-tecnologia"),true);
  a.equal(revisionAntesDePublicar([{id:"a2",kind:"logic",op:"approve",revisionPublicacion:false,then:"p1",else:"r1"}] as any,"a2","video-diario-tecnologia"),false);
});
test("Homura y las plantillas de fábrica usan una sola revisión final, también al elegir directo",async()=>{
  for(const modo of ["revision","directo"] as const){const m=mundo(),w=motor(m,modo);const step:any={id:"a2",kind:"logic",op:"approve",title:"¿Publico esto?",message:"Revisa la pieza",then:"p1",else:"r1"};w.ctx.tplId="video-diario-tecnologia";w.ctx.tpl={id:w.ctx.tplId,steps:[step,{id:"p1",kind:"logic",op:"switch",value:"api"}]};
    const r=await w.r.exec(w.bot,step,w.ctx);a.equal(r.to,"p1");a.match(r.note,/contenido final/);a.equal(w.ctx.humanOk,undefined);a.equal(w.enviados.length,0);
  }
});
test("preparar conserva el texto completo y copias exactas y no concede un envío",async()=>{
  const m=mundo(),p=await pendiente(m);a.equal(p.estado,"pendiente");a.equal(p.texto,borrador().texto);a.notEqual(p.medios[0].archivo,"C:/media/video.mp4");a.equal(m.files.get(p.medios[0].archivo),"video-original");a.equal(p.carga.video,p.medios[0].archivo);a.equal(m.guardado[0].id,p.id);
  await a.rejects(m.r.decidir(p.id,true),/preparando esta aprobación/);
});
test("repetir la misma espera conserva una única revisión",async()=>{
  const m=mundo(),p=await pendiente(m);await a.rejects(m.r.preparar(borrador()),RevisionPendiente);a.equal(m.r.lista().length,1);a.equal(m.r.lista()[0].id,p.id);
});
test("un montaje observado queda visible con su diagnóstico y sin autorización de envío", async () => {
  const m = mundo();
  const { botId, bot, runId, stepId, tarjeta } = borrador();
  const guardar = () => m.r.mostrarAjustes({ botId, bot, runId, stepId, tarjeta, titulo: "Noticia" }, "C:/media/video.mp4", "Escena 3 cortada.");
  await guardar();
  await guardar();
  const [p] = m.guardado;
  a.equal(m.guardado.length, 1);
  a.equal(p.estado, "ajustes");
  a.equal(m.files.get(p.medios[0].archivo), "video-original");
  a.match(piezaHtml(p), /Requiere ajustes.*Escena 3 cortada/s);
  a.doesNotMatch(piezaHtml(p), /data-pub-approve/);
  await a.rejects(m.r.decidir(p.id, true), /ya no está pendiente/);
});
test("aprobar entrega la carga revisada una sola vez y publicada no se puede repetir",async()=>{
  const m=mundo(),p=await aprobar(m);const t=await m.r.preparar(borrador());a.equal(t.id,p.id);a.equal(t.carga.video,p.medios[0].archivo);a.equal(m.r.lista()[0].estado,"publicando");
  await a.rejects(m.r.preparar(borrador()),/ya fue enviada/);await m.r.terminar(p.id,undefined,"id-publicado");await a.rejects(m.r.preparar(borrador()),/ya fue enviada/);
});
test("rechazar no entrega la carga y una retomada manual tampoco publica",async()=>{
  const m=mundo(),p=await pendiente(m);await m.r.decidir(p.id,false);await a.rejects(m.r.preparar(borrador()),/rechazada por ti/);a.equal(m.r.lista()[0].estado,"rechazada");
});
test("Threads: aprobar publica EXACTAMENTE lo revisado aunque al retomar el texto se recalcule distinto (no nace otra revisión)",async()=>{
  for(const cambio of [{texto:"Texto recalculado por el modelo",carga:{...borrador().carga,message:"Texto recalculado por el modelo"}},{destino:"Otra cuenta",carga:{...borrador().carga,author:"urn:li:person:otra"}}]){
    const m=mundo(),p=await aprobar(m);
    const t=await m.r.preparar(borrador(cambio));                 // el motor re-ejecuta la tarjeta al retomar
    a.equal(t.id,p.id);a.equal(t.carga.message,borrador().texto); // sale el texto REVISADO, no el recalculado
    a.equal(t.carga.author,"urn:li:person:propio");               // y el destino revisado
    a.equal(m.r.lista().length,1);a.equal(m.r.lista()[0].estado,"publicando");a.equal(m.r.lista()[0].texto,borrador().texto);
  }
});
test("lo pendiente de otra red no se sustituye al retomar si el video es el mismo; con otro video sí nace una revisión nueva",async()=>{
  const m=mundo(),p=await pendiente(m);
  await a.rejects(m.r.preparar(borrador({texto:"otro texto del modelo",carga:{...borrador().carga,message:"otro texto del modelo"}})),RevisionPendiente);
  a.equal(m.r.lista().length,1);a.equal(m.r.lista()[0].id,p.id);a.equal(m.r.lista()[0].estado,"pendiente");a.equal(m.r.lista()[0].texto,borrador().texto);
  m.files.set("C:/media/video.mp4","video-nuevo");await a.rejects(m.r.preparar(borrador()),RevisionPendiente);
  a.equal(m.r.lista().length,2);a.equal(m.r.lista()[0].estado,"rechazada");a.equal(m.r.lista().at(-1)!.estado,"pendiente");
});
test("cambiar bytes del archivo original o de su copia nunca reutiliza la aprobación",async()=>{
  const m=mundo();await aprobar(m);m.files.set("C:/media/video.mp4","video-distinto");await a.rejects(m.r.preparar(borrador()),RevisionPendiente);a.equal(m.r.lista().length,2);
  const n=mundo(),p=await aprobar(n);n.files.set(p.medios[0].archivo,"copia-alterada");await a.rejects(n.r.preparar(borrador()),/Cambió un archivo/);a.equal(n.r.lista()[0].estado,"aprobada");
});
test("la recarga conserva pendientes y revoca aprobaciones no consumidas",async()=>{
  const m=mundo(),p=await aprobar(m);const r=new RevisionesPublicacion(m.io);await r.cargar();a.equal(r.lista()[0].estado,"pendiente");a.equal(r.lista()[0].puntoId,"punto-1");await a.rejects(r.preparar(borrador()),RevisionPendiente);a.equal(r.lista()[0].id,p.id);
});
test("un cierre durante el envío queda como resultado incierto y no se publica automáticamente",async()=>{
  const m=mundo();await aprobar(m);await m.r.preparar(borrador());const r=new RevisionesPublicacion(m.io);await r.cargar();a.equal(r.lista()[0].estado,"error");a.match(r.lista()[0].motivo!,/Comprueba la red/);
  await a.rejects(r.preparar(borrador()),/resultado incierto/);await a.rejects(r.preparar(borrador({texto:"otra versión"})),/resultado incierto/);
  await r.confirmarNoPublicado(r.lista()[0].id);a.equal(r.lista()[0].estado,"pendiente");await a.rejects(r.preparar(borrador()),RevisionPendiente);
});
test("dos clics simultáneos solo conceden una aprobación",async()=>{
  const m=mundo(),p=await pendiente(m);await m.r.vincular(p.id,true);
  const rs=await Promise.allSettled([m.r.decidir(p.id,true),m.r.decidir(p.id,true)]);a.equal(rs.filter(x=>x.status==="fulfilled").length,1);
});
test("video, imagen, texto y detalles se escapan como datos sin truncar el post",async()=>{
  const m=mundo(),p=await pendiente(m,borrador({texto:'<script>alert(1)</script>\n'+"x".repeat(8000),medios:[{campo:"video",archivo:"C:/media/video.mp4",tipo:"video"},{campo:"imagen",archivo:"C:/media/foto.png",tipo:"imagen"}],carga:{video:"C:/media/video.mp4",imagen:"C:/media/foto.png"}}));
  const html=piezaHtml({...p,medios:p.medios.map(x=>({...x,src:"https://vscode-resource.test/"+x.tipo}))});a.ok(!html.includes("<script>"));a.ok(html.includes("&lt;script&gt;"));a.ok(html.includes("x".repeat(8000)));a.match(html,/<video controls playsinline preload="metadata"/);a.match(html,/<img /);a.ok(!html.includes("autoplay"));
});
function motor(m:ReturnType<typeof mundo>,modo?:"revision"|"directo"){
  const bot:any={id:"homura",name:"Homura",publicacion:modo,vars:{}},enviados:any[]=[];
  const r:any=Object.create(FlowRunner.prototype),composiciones:any[]=[];
  Object.assign(r,{storageDir:"C:/test",deps:{compose:async(o:any)=>{composiciones.push(o);return {estado:"publicado",id:"video-test1",url:"https://example.test/post"};}},store:{bot:()=>bot},publicaciones:m.r,publicacionesReady:Promise.resolve(),cancelled:new Set(),out:{appendLine:()=>{}},guardarSitios:()=>{},env:()=>({storageDir:"C:/test"}),accounts:{list:async()=>[]},objetivosEjecutando:new Set(),notifier:{config:{linkedin:{author:"urn:li:person:propio",nombre:"Perfil propio"}},linkedinPublish:async(text:any,media:any)=>{enviados.push({text,media});return {id:"post-doble",mensaje:"enviado"};}}});
  const ctx:any={vars:{TEXTO:"Texto resuelto de la IA",VIDEO:"C:/media/video.mp4"},steps:{},trigger:{},publicacionRunId:"run-real"};
  const step:any={id:"enviar",kind:"notify",channel:"linkedin",title:"Enviar post",message:"{{vars.TEXTO}}",video:"{{vars.VIDEO}}"};
  return {r,bot,ctx,step,enviados,composiciones,exec:()=>r.exec(bot,step,ctx)};
}
test("límite real LinkedIn: primero retiene, después de aprobar envía la copia mostrada",async()=>{
  const m=mundo(),w=motor(m);await a.rejects(w.exec(),RevisionPendiente);a.equal(w.enviados.length,0);const p=m.r.lista()[0];a.equal(p.texto,"Texto resuelto de la IA");await m.r.vincular(p.id,true);await m.r.decidir(p.id,true);await w.exec();a.equal(w.enviados.length,1);a.equal(w.enviados[0].text,p.texto);a.equal(w.enviados[0].media.video,p.medios[0].archivo);a.equal(m.r.lista()[0].estado,"publicada");await a.rejects(w.exec(),/ya fue enviada/);a.equal(w.enviados.length,1);
});
test("Homura elige una sola red al aprobar, incluso con publicación directa configurada",async()=>{
  for(const red of ["linkedin","instagram","tiktok"] as const){
    const m=mundo(),w=motor(m,"directo");
    w.step.redesVideo={instagram:"Texto del Reel",tiktok:"Texto de TikTok"};
    const n=externos.length;
    await a.rejects(w.exec(),RevisionPendiente);
    const p=m.r.lista()[0];
    a.equal(w.enviados.length,0);
    a.equal(externos.length,n);
    a.match(piezaHtml(p),/Canales de difusión/);a.match(piezaHtml(p),new RegExp(`data-pub-approve="${p.id}" data-red="${red}"`));   // rediseño: se aprueba en el panel de cada canal
    a.deepEqual(p.destinos?.map(d=>d.id),["linkedin","instagram","tiktok"]);
    await m.r.vincular(p.id,true);
    await a.rejects(m.r.decidir(p.id,true),/Elige una red/);
    await m.r.decidir(p.id,true,red);
    await w.exec();
    const hecha=m.r.lista()[0];
    a.equal(hecha.redElegida,red);
    a.equal(hecha.estado,"publicada");
    a.equal(w.enviados.length,red==="linkedin"?1:0);
    a.equal(externos.length,n);
    if(red==="linkedin")a.equal(w.enviados[0].media.video,p.medios[0].archivo);
    else {
      a.equal(w.composiciones[0].text,red==="instagram"?"Texto del Reel":"Texto de TikTok");
      a.equal(w.composiciones[0].file,p.medios[0].archivo);
      a.equal(w.composiciones[0].publish,true);
    }
    await a.rejects(w.exec(),/ya se procesó/);
    a.equal(m.r.lista().length,1);
  }
});
test("corrida múltiple manual publica solo en cuentas confirmadas y registra por separado las demás", async () => {
  const m = mundo(), w = motor(m, "directo");
  w.ctx.attended = true;
  w.step.revisionObligatoria = false;
  w.step.redesVideo = { envioDirecto: true, instagram: "Instagram", threads: "Threads", tiktok: "TikTok", youtube: "YouTube" };
  await w.exec();
  const piezas = m.r.lista();
  a.equal(w.enviados.length, 1);
  a.equal(w.composiciones.length, 0);
  a.equal(piezas.find(p => p.red === "LinkedIn")?.estado, "publicada");
  a.deepEqual(piezas.filter(p => p.estado === "sin-conexion").map(p => p.red).sort(), ["Instagram", "Threads", "TikTok", "YouTube"]);
  a.match(piezaHtml(piezas.find(p => p.red === "YouTube")!), /Falta conexión/);
  await w.exec();
  a.equal(w.enviados.length, 1);
  a.equal(m.r.lista().length, 5);

  const programado = motor(mundo(), "directo");
  Object.assign(programado.step, w.step);
  await a.rejects(programado.exec(), RevisionPendiente);
  a.equal(programado.enviados.length, 0);
});

test("directo explícito envía sin esperar revisión y registra el resultado; Probar no envía",async()=>{
  const m=mundo(),w=motor(m,"directo");await w.exec();a.equal(w.enviados.length,1);a.equal(m.r.lista()[0].estado,"publicada");await a.rejects(w.exec(),/ya fue enviada/);a.equal(w.enviados.length,1);
  const n=mundo(),v=motor(n);v.ctx.dry=true;await v.exec();a.equal(v.enviados.length,0);a.equal(n.r.lista().length,0);
});
test("un envío directo incierto no se repite sin decisión humana",async()=>{
  const m=mundo(),w=motor(m,"directo");let sends=0;w.r.notifier.linkedinPublish=async()=>{sends++;throw new Error("se perdió la respuesta");};await a.rejects(w.exec(),/se perdió/);a.equal(m.r.lista()[0].estado,"error");await a.rejects(w.exec(),/resultado incierto/);a.equal(sends,1);
  w.ctx.publicacionRunId="otra-ejecucion";w.step.id="otro-id";w.step.title="otro nombre";await a.rejects(w.exec(),/resultado incierto/);a.equal(sends,1);
});
test("ordenar claves o cambiar la ejecución no elude un envío incierto; errores heredados requieren decisión",async()=>{
  const m=mundo();const t=await m.r.preparar(borrador(),true);await m.r.terminar(t.id,"respuesta perdida");
  const b=borrador({runId:"nuevo-run",stepId:"otro-paso",carga:Object.fromEntries(Object.entries(borrador().carga).reverse())});await a.rejects(m.r.preparar(b,true),/resultado incierto/);
  const legado=clone(m.guardado);delete legado[0].contenido;const n=mundo(legado);await n.r.cargar();await a.rejects(n.r.preparar(b,true),/resultado incierto/);
});
test("Facebook muestra el enlace completo e Instagram copia cada imagen del carrusel",async()=>{
  const m=mundo(),w=motor(m);await a.rejects(w.r.exec(w.bot,{id:"fb",kind:"conn",op:"facebook.publicar",title:"Link",texto:"Noticia",enlace:"https://example.test/articulo-completo",account:"propia",pagina:"123"},w.ctx),RevisionPendiente);
  a.match(piezaHtml(m.r.lista()[0]),/https:\/\/example.test\/articulo-completo/);
  const n=mundo(),v=motor(n);await a.rejects(v.r.exec(v.bot,{id:"ig",kind:"conn",op:"instagram.publicar",title:"Carrusel",texto:"Fotos",archivos:["C:/media/foto.png","C:/media/foto.png"],account:"propia",pagina:"123"},v.ctx),RevisionPendiente);
  const p=n.r.lista()[0];a.equal(p.medios.length,2);a.deepEqual(p.carga.archivos,p.medios.map(x=>x.archivo));
});
test("la revisión de Meta no aprueba medios remotos sin una copia visible y estable",async()=>{
  for(const campos of [{url:"https://example.test/imagen.jpg"},{urls:["https://example.test/a.jpg"]},{videoUrl:"https://example.test/video.mp4"}]){const m=mundo(),w=motor(m);await a.rejects(w.r.exec(w.bot,{id:"ig",kind:"conn",op:"instagram.publicar",title:"Remoto",texto:"Post",...campos},w.ctx),/descárgalo primero/);a.equal(m.r.lista().length,0);}
});
test("las publicaciones web y Meta se retienen antes de abrir navegador o llamar APIs",async()=>{
  for(const step of [{id:"w",kind:"web",op:"compose",title:"Red",url:"https://www.linkedin.com/",texto:"Post",publicar:"si"},{id:"m",kind:"conn",op:"facebook.publicar",title:"Página",texto:"Post",account:"meta-propia",pagina:"123"}]){
    const m=mundo(),w=motor(m);await a.rejects(w.r.exec(w.bot,step,w.ctx),RevisionPendiente);a.equal(m.r.lista()[0].texto,"Post");a.equal(w.enviados.length,0);
  }
});
test("un retry de tarjeta no convierte la revisión en un bucle",async()=>{
  const m=mundo(),w=motor(m);w.step.retries=3;await a.rejects(w.r.execWithRetry(w.bot,w.step,w.ctx),RevisionPendiente);a.equal(m.r.lista().length,1);a.equal(w.enviados.length,0);
});
test("objetivos delegan solo publicaciones a su revisión final y conservan permisos de correo",()=>{
  const f:any={steps:[{kind:"notify",channel:"linkedin",id:"l",title:"LinkedIn"},{kind:"notify",channel:"email",id:"e",title:"Correo"}]};
  a.equal(clasificarSalida(f).length,2);a.deepEqual(clasificarSalida(f,true).map(x=>x.tarjeta),["Correo"]);
});
test("los subtítulos siguen junto al MP4 aprobado y se pueden leer en la revisión",async()=>{
  a.equal(nombreCopiaPublicacion({campo:"video",archivo:"C:/media/video.mp4",tipo:"video"},0),"0.mp4");
  a.equal(nombreCopiaPublicacion({campo:"subtitulos",archivo:"C:/media/video.srt",tipo:"subtitulos"},1),"0.srt");
  const m=mundo();m.files.set("C:/media/video.srt","1\n00:00:00,000 --> 00:00:01,000\nHola");
  const p=await pendiente(m,borrador({carga:{...borrador().carga,subtitulos:"C:/media/video.srt"},medios:[...borrador().medios,{campo:"subtitulos",archivo:"C:/media/video.srt",tipo:"subtitulos",texto:"Hola"}]}));
  a.match(piezaHtml(p),/Subtítulos del video/);a.match(piezaHtml(p),/Hola/);
});
test("un objetivo queda esperando la publicación sin cambiar de camino ni regenerar el video",async()=>{
  const plantillas=new Map<string,any>();let llamadas=0,ejecuciones=0,aprobaciones=0;
  const flow={schema:"pradera.flow/1",id:"pieza",version:1,name:"Pieza",steps:[{id:"t",kind:"trigger",trigger:"manual",title:"Inicio"},{id:"p",kind:"notify",channel:"linkedin",title:"Publicar",message:"Post",writes:true}]};
  const deps:any={contrato:async()=>"contrato",guardarPlantilla:async(f:any)=>{plantillas.set(f.id,f);},codigoSinAprobar:()=>[],pedirAprobacion:async()=>{aprobaciones++;return true;},
    preguntar:async()=>{llamadas++;return llamadas===1?'```objetivo\n{"estado":"seguir","motivo":"publicar","enfoque":"publicar"}\n```\n```flow\n'+JSON.stringify(flow)+'\n```':'```objetivo\n{"estado":"cumplido","motivo":"publicado"}\n```';},
    ejecutar:async(punto?:string)=>{ejecuciones++;return ejecuciones===1?{id:"punto-real",ok:false,publicacionPendiente:"revision-1",retomable:true,steps:[],ms:1}:{id:"retomada",ok:true,steps:[],ms:1};},
    cancelarEjecucion(){},guardar:async()=>{},secretos:()=>[],plantillaActual:(id:string)=>plantillas.get(id),siguienteVersion:()=>1,dormir:async()=>{}};
  const g=await cumplirObjetivo({botId:"homura-prueba",goal:metaNueva({text:"Publicar la pieza",maxVueltas:4})} as any,deps);
  a.equal(g.estado,"esperando");a.equal(g.esperaTipo,"publicacion");a.equal(g.puntoLectura,"punto-real");a.equal(llamadas,1);a.equal(ejecuciones,1);a.equal(aprobaciones,0);a.equal(g.fallasSeguidas??0,0);
  const g2=await cumplirObjetivo({botId:"homura-prueba",goal:g} as any,deps);
  a.equal(g2.estado,"cumplido");a.equal(ejecuciones,2);a.equal(llamadas,2);
});
test("un envío parcial detiene el flujo y continúa el mismo ID con la copia aprobada",async()=>{
  const m=mundo(),w=motor(m);w.step.redesVideo={instagram:"Reel",tiktok:"TikTok",youtube:"Descripción"};
  const enviados:any[]=[];
  w.r.deps.compose=async(o:any)=>{enviados.push(o);return enviados.length===1?{estado:"parcial",id:"aB27x_REJm4",motivo:"Procesando"}:{estado:"publicado",id:"aB27x_REJm4"};};
  await a.rejects(w.exec(),RevisionPendiente);const p=m.r.lista()[0];await m.r.vincular(p.id,true);await m.r.decidir(p.id,true,"youtube");
  await a.rejects(w.exec(),RevisionPendiente);a.equal(m.r.lista()[0].estado,"incompleta");a.equal(enviados[0].privacy,"public");a.equal(enviados[0].madeForKids,false);
  await a.rejects(m.r.decidir(p.id,true,"instagram"),/misma red/);
  await m.r.decidir(p.id,true);await w.exec();a.equal(enviados[1].resumeExisting,true);a.equal(enviados[1].existingVideoId,"aB27x_REJm4");a.equal(enviados[1].file,p.medios[0].archivo);a.equal(m.r.lista()[0].estado,"publicada");
});
test("renombrar la fuente o recargar conserva la continuación y no crea otra subida",async()=>{
  const m=mundo(),p=await aprobar(m);await m.r.preparar(borrador());await m.r.incompleta(p.id,{id:"aB27x_REJm4",publicado:false},"Procesando");
  m.files.set("C:/media/renombrado.mp4",m.files.get("C:/media/video.mp4")!);
  const b=borrador({carga:{...borrador().carga,video:"C:/media/renombrado.mp4"},medios:[{campo:"video",archivo:"C:/media/renombrado.mp4",tipo:"video"}]});
  await a.rejects(m.r.preparar(b),RevisionPendiente);a.equal(m.r.lista().length,1);
  await m.r.decidir(p.id,true);const recargada=new RevisionesPublicacion(m.io);await recargada.cargar();a.equal(recargada.lista()[0].estado,"incompleta");
  await recargada.decidir(p.id,true);const t=await recargada.preparar(b);a.equal((t.resultadoAnterior as any).id,"aB27x_REJm4");a.equal(t.carga.video,p.medios[0].archivo);
});
test("renombrar una pieza ya publicada en el mismo paso no concede otro envío",async()=>{
  const m=mundo(),p=await aprobar(m);await m.r.preparar(borrador());await m.r.terminar(p.id,undefined,"id-remoto");
  m.files.set("C:/media/otra-ruta.mp4",m.files.get("C:/media/video.mp4")!);
  const b=borrador({carga:{...borrador().carga,video:"C:/media/otra-ruta.mp4"},medios:[{campo:"video",archivo:"C:/media/otra-ruta.mp4",tipo:"video"}]});
  await a.rejects(m.r.preparar(b),/ya fue enviada/);a.equal(m.r.lista().length,1);
});
test("la copia de escucha conserva muestras y estéreo sin normalizar el volumen",()=>{
  const audio=require("../media/audio/analisis.js");
  const b=audio.pcmEstereo16(new Float32Array([0,.5,-1]),new Float32Array([1,-.5,0]));
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength);a.deepEqual(Array.from({length:6},(_,i)=>v.getInt16(i*2,true)),[0,32767,16384,-16383,-32767,0]);
  a.equal(audio.pcmEstereo16(new Float32Array([.5])).length,4);
});
test("la pista de escucha sigue reproducir, pausa, búsqueda y velocidad del video",async()=>{
  class Medio extends EventTarget{currentTime=0;playbackRate=1;paused=true;muted=false;async play(){if(!this.paused)return;this.paused=false;this.dispatchEvent(new Event("play"));}pause(){if(this.paused)return;this.paused=true;this.dispatchEvent(new Event("pause"));}}
  const v=new Medio(),audio=new Medio(),cerrar=sincronizarAudioRevision(v,audio);v.currentTime=3;await v.play();a.equal(v.muted,true);a.equal(audio.currentTime,3);a.equal(audio.paused,false);
  v.currentTime=8;v.dispatchEvent(new Event("seeking"));a.equal(audio.currentTime,8);v.playbackRate=1.75;v.dispatchEvent(new Event("ratechange"));a.equal(audio.playbackRate,1.75);
  audio.currentTime=12;audio.dispatchEvent(new Event("seeking"));a.equal(v.currentTime,12);audio.pause();a.equal(v.paused,true);await v.play();v.dispatchEvent(new Event("ended"));a.equal(audio.paused,true);cerrar();
});
test("destinos del bot: se reconocen las tarjetas de destino de la plantilla y solo se guardan las redes apagadas",()=>{
  a.equal(redDeTarjeta({kind:"notify",channel:"linkedin"} as any),"linkedin");
  a.equal(redDeTarjeta({kind:"notify",channel:"linkedin",redesVideo:{}} as any),undefined);
  a.equal(redDeTarjeta({kind:"notify",channel:"email"} as any),undefined);
  a.equal(redDeTarjeta({kind:"conn",op:"instagram.publicar_directo"} as any),"instagram");
  a.equal(redDeTarjeta({kind:"conn",op:"instagram.publicar"} as any),"instagram");
  a.equal(redDeTarjeta({kind:"conn",op:"tiktok.publicar"} as any),"tiktok");
  a.equal(redDeTarjeta({kind:"conn",op:"threads.publicar"} as any),"threads");
  a.equal(redDeTarjeta({kind:"conn",op:"youtube.publicar"} as any),"youtube");
  a.equal(redDeTarjeta({kind:"conn",op:"tiktok.estado"} as any),undefined);
  a.equal(redDeTarjeta({kind:"conn",op:"facebook.publicar"} as any),"facebook");a.equal(redDeTarjeta({kind:"conn",op:"facebook.reel"} as any),"facebook");a.equal(redDeTarjeta({kind:"conn",op:"facebook.comentarios"} as any),undefined);
  const cinco:any[]=[{kind:"conn",op:"youtube.publicar"},{kind:"conn",op:"threads.publicar"},{kind:"logic",op:"paralelo"},{kind:"conn",op:"tiktok.publicar"},{kind:"conn",op:"instagram.publicar_directo"},{kind:"notify",channel:"linkedin"}];
  a.deepEqual(redesDePlantilla(cinco),["linkedin","instagram","tiktok","threads","youtube"]);
  a.deepEqual(redesDePlantilla([{kind:"notify",channel:"linkedin",redesVideo:{instagram:"",tiktok:"",youtube:""}}] as any),["linkedin","instagram","tiktok","youtube"]);
  a.deepEqual(redesDePlantilla([{kind:"notify",channel:"email"},{kind:"conn",op:"facebook.comentarios"}] as any),[]);
  a.deepEqual(destinosBot({linkedin:false,instagram:true,otra:false,tiktok:"no"}),{linkedin:false});
  a.equal(destinosBot({linkedin:true}),undefined);a.equal(destinosBot(null),undefined);a.equal(destinosBot([false]),undefined);
  a.equal(destinoApagado({linkedin:false},"linkedin"),true);a.equal(destinoApagado({linkedin:false},"instagram"),false);a.equal(destinoApagado(undefined,"linkedin"),false);a.equal(destinoApagado({linkedin:false},undefined),false);
});
test("destinos del bot: una red apagada omite su tarjeta sin revisión ni envío; al encenderla vuelve a publicar",async()=>{
  const m=mundo(),w=motor(m,"directo");w.bot.destinos={linkedin:false};
  const r=await w.exec();a.equal(r.omitida,true);a.equal(r.red,"LinkedIn");a.equal(w.enviados.length,0);a.equal(m.r.lista().length,0);
  const n=mundo(),v=motor(n);v.bot.destinos={linkedin:false};a.equal((await v.exec()).omitida,true);a.equal(n.r.lista().length,0);
  delete w.bot.destinos;await w.exec();a.equal(w.enviados.length,1);a.equal(m.r.lista()[0].estado,"publicada");
  const o=mundo(),x=motor(o,"directo");x.bot.destinos={instagram:false};await x.exec();a.equal(x.enviados.length,1);
});
test("destinos del bot: la revisión de un video para varias redes no ofrece las apagadas",async()=>{
  const m=mundo(),w=motor(m);w.step.redesVideo={instagram:"Texto del Reel",tiktok:"Texto de TikTok"};w.bot.destinos={linkedin:false};
  await a.rejects(w.exec(),RevisionPendiente);
  a.deepEqual(m.r.lista()[0].destinos!.map(d=>d.id),["instagram","tiktok"]);
  const n=mundo(),v=motor(n);v.step.redesVideo={instagram:"Texto del Reel",tiktok:"Texto de TikTok"};v.bot.destinos={linkedin:false,instagram:false,tiktok:false};
  a.equal((await v.exec()).omitida,true);a.equal(n.r.lista().length,0);
});
test("destinos del bot: el ajuste global apaga la red en todos los bots y se suma a lo que apaga cada uno",async()=>{
  a.deepEqual(destinosEfectivos(undefined,undefined),{});
  a.deepEqual(destinosEfectivos({instagram:false},["linkedin","desconocida"]),{linkedin:false,instagram:false});
  a.deepEqual(destinosEfectivos({linkedin:true} as any,"linkedin"),{});
  const m=mundo(),w=motor(m,"directo");
  (ajustes as any)["publicaciones.destinosApagados"]=["linkedin"];
  try{const r=await w.exec();a.equal(r.omitida,true);a.equal(w.enviados.length,0);a.equal(m.r.lista().length,0);}
  finally{delete (ajustes as any)["publicaciones.destinosApagados"];}
  await w.exec();a.equal(w.enviados.length,1);
});

// ---------- Eliminar y publicar por red ----------
const reg=(id:string,estado:Publicacion["estado"],x:Partial<Publicacion>={}):Publicacion=>({id,huella:"h"+id,botId:"homura",bot:"Homura",runId:"ejecucion-1",stepId:"paso-"+id,tarjeta:"Tarjeta",red:"LinkedIn",destino:"Perfil",texto:"Texto "+id,titulo:"Pieza",carga:{video:`C:/revisiones/${id}/0.mp4`},estado,at:"2026-11-27T10:00:00Z",
  medios:[{campo:"video",archivo:`C:/revisiones/${id}/0.mp4`,tipo:"video",hash:"v".repeat(64)}],...x});
async function publicadaEn(m:ReturnType<typeof mundo>,x:Partial<BorradorPublicacion>={}){const p=await aprobar(m,borrador(x));await m.r.terminar(p.id,undefined,'{"url":"https://example.test/post"}');return p.id;}

test("eliminar: toda pieza se puede eliminar (también error e incompleta, 0.37.10); solo publicando y aprobada esperan, con un mensaje claro",async()=>{
  for(const e of ["pendiente","rechazada","publicada","preparada","ajustes","corregida","sin-conexion","error","incompleta"] as const){
    const m=mundo([reg("a",e),reg("b","rechazada")]);await m.r.cargar();
    await m.r.eliminar("a");
    a.deepEqual(m.r.lista().map(p=>p.id),["b"],e);
    a.deepEqual((m.guardado as Publicacion[]).filter(p=>!p.eliminada).map(p=>p.id),["b"],e);
  }
  for(const [e,msg] of [["publicando",/se está enviando/i],["aprobada",/aprobación/]] as const){
    a.equal(puedeEliminar({estado:e}).ok,false);a.match((puedeEliminar({estado:e}) as {motivo:string}).motivo,msg);
  }
  for(const e of ["error","incompleta"] as const){      // 0.37.10: se eliminan igual y no dejan marca (no se sabe si salió: lo que esté en la red no se borra)
    const m=mundo([reg("a",e)]);await m.r.cargar();
    await m.r.eliminar("a");a.equal(m.r.lista().length,0);a.equal((m.guardado as Publicacion[]).filter(p=>p.eliminada).length,0);
  }
  // publicando e incierto: al recargar el IDE queda en error y ahora se puede eliminar
  const p=mundo([reg("a","publicando")]);await p.r.cargar();a.equal(p.r.lista()[0].estado,"error");await p.r.eliminar("a");a.equal(p.r.lista().length,0);
  const n=mundo([reg("a","error")]);await n.r.cargar();
  await n.r.confirmarNoPublicado("a");await n.r.eliminar("a");a.equal(n.r.lista().length,0);
  await a.rejects(n.r.eliminar("a"),/No encontré/);
});

test("eliminar: borra las copias y su pista de audio, pero no un archivo que otra publicación sigue usando ni el respaldo",async()=>{
  const compartido="C:/revisiones/otra/0.mp4";
  const m=mundo([
    reg("a","rechazada",{medios:[{campo:"video",archivo:"C:/revisiones/a/0.mp4",tipo:"video",hash:"1".repeat(64)},{campo:"imagen",archivo:"C:/revisiones/a/1.png",tipo:"imagen",hash:"2".repeat(64)}]}),
    reg("b","rechazada",{medios:[{campo:"video",archivo:compartido,tipo:"video",hash:"3".repeat(64)}]}),
    reg("c","rechazada",{medios:[{campo:"video",archivo:compartido,tipo:"video",hash:"3".repeat(64)},{campo:"imagen",archivo:"C:/revisiones/c/1.png",tipo:"imagen",hash:"4".repeat(64)}]}),
  ]);await m.r.cargar();
  await m.r.eliminar("a");
  a.deepEqual(m.borrados[0],{id:"a",archivos:["C:/revisiones/a/0.mp4","C:/revisiones/a/0.mp4.audio.wav","C:/revisiones/a/1.png"],carpeta:true});
  await m.r.eliminar("c");
  // el MP4 compartido (y su audio) se conserva porque «b» lo usa; solo se va la imagen propia y la carpeta se queda
  a.deepEqual(m.borrados[1],{id:"c",archivos:["C:/revisiones/c/1.png"],carpeta:false});
  a.ok(m.r.lista().some(p=>p.id==="b"&&p.medios[0].archivo===compartido));
  await m.r.eliminar("b");
  a.deepEqual(m.borrados[2],{id:"b",archivos:[compartido,compartido+".audio.wav"],carpeta:true});
  a.ok(!m.borrados.flatMap(x=>x.archivos).some(f=>/respaldo/i.test(f)));
  // un fallo al borrar archivos no deshace la eliminación del registro
  const n=mundo([reg("z","rechazada")]);n.io.borrar=async()=>{throw new Error("EBUSY");};await n.r.cargar();await n.r.eliminar("z");a.equal(n.r.lista().length,0);
});

test("eliminar una publicada deja una marca mínima: el bot no vuelve a enviar sola esa pieza a esa red",async()=>{
  const m=mundo();const id=await publicadaEn(m);
  const hash=m.r.lista()[0].medios[0].hash!;
  await m.r.eliminar(id);
  a.equal(m.r.lista().length,0);
  const marca=m.guardado[0] as Publicacion;
  a.equal(marca.eliminada,true);a.equal(marca.estado,"publicada");a.equal(marca.texto,"");a.deepEqual(marca.carga,{});a.equal(marca.medios[0].archivo,"");a.equal(marca.medios[0].hash,hash);
  a.deepEqual(m.r.marcas(),[{botId:"homura",red:"LinkedIn",hashes:[hash]}]);
  a.equal(m.r.yaPublicada("homura","linkedin",hash),true);a.equal(m.r.yaPublicada("homura","instagram",hash),false);a.equal(m.r.yaPublicada("otro","linkedin",hash),false);
  // la misma corrida y una corrida nueva con el mismo video a la misma red se frenan
  await a.rejects(m.r.preparar(borrador()),/ya (se publicó|fue enviada)/);
  await a.rejects(m.r.preparar(borrador({runId:"ejecucion-2",stepId:"otro"})),/ya se publicó en LinkedIn/);
  // otra red sí se puede proponer; un video distinto a la misma red también
  await a.rejects(m.r.preparar(borrador({runId:"ejecucion-2",stepId:"ig",red:"Instagram"})),RevisionPendiente);
  m.files.set("C:/media/otro.mp4","otro-video");
  await a.rejects(m.r.preparar(borrador({runId:"ejecucion-3",carga:{video:"C:/media/otro.mp4"},medios:[{campo:"video",archivo:"C:/media/otro.mp4",tipo:"video"}]})),RevisionPendiente);
  // sobrevive a recargar el IDE
  const r2=new RevisionesPublicacion(m.io);await r2.cargar();
  a.equal(r2.yaPublicada("homura","linkedin",hash),true);
  await a.rejects(r2.preparar(borrador({runId:"ejecucion-9",stepId:"x"})),/ya se publicó en LinkedIn/);
  // revisión para varias redes: elegir la red ya publicada se bloquea al aprobar
  const d=mundo();const pub=await publicadaEn(d,{red:"Instagram",stepId:"ig"});await d.r.eliminar(pub);
  const dest=[{id:"instagram" as const,destino:"Cuenta",texto:"x",manual:false},{id:"tiktok" as const,destino:"Cuenta",texto:"y",manual:false}];
  await a.rejects(d.r.preparar(borrador({runId:"r2",stepId:"multi",red:"Elegir red",destinos:dest})),RevisionPendiente);
  const rev=d.r.lista().find(p=>p.stepId==="multi")!;await d.r.vincular(rev.id,true);
  await a.rejects(d.r.decidir(rev.id,true,"instagram"),/ya se publicó en Instagram/);
  a.equal((await d.r.decidir(rev.id,true,"tiktok")).estado,"aprobada");
  // eliminar una rechazada no deja marca
  const n=mundo([reg("r","rechazada")]);await n.r.cargar();await n.r.eliminar("r");a.deepEqual(n.r.marcas(),[]);a.equal(n.guardado.length,0);
});

test("el cuadro de eliminar dice qué se borra, qué queda en las redes y que el respaldo no se toca",()=>{
  const t=textoEliminar([reg("a","publicada",{red:"Instagram"}),reg("b","rechazada")],"Qué pasa si el líder no responde");
  a.match(t.mensaje,/Qué pasa si el líder no responde/);
  a.match(t.detalle,/2 registros/);a.match(t.detalle,/2 copias/);a.match(t.detalle,/NO se borra de allí/);a.match(t.detalle,/Instagram/);a.match(t.detalle,/respaldo de videos no se toca/);
  a.doesNotMatch(textoEliminar([reg("c","rechazada")],"x").detalle,/NO se borra de allí/);
});

test("estado por red: libre, publicada con enlace, pendiente, apagada, sin conexión y marca de lo eliminado",()=>{
  const p=(id:string,red:string,estado:Publicacion["estado"],x:Partial<Publicacion>={})=>reg(id,estado,{red,...x});
  const enlace=(x:Publicacion)=>x.resultado?JSON.parse(x.resultado).url:undefined;
  const todas=[p("li","LinkedIn","publicada",{resultado:'{"url":"https://example.test/li"}'}),p("ig","Instagram","pendiente",{retomable:true}),p("tt","TikTok","sin-conexion"),p("th","Threads","error"),p("yt","YouTube","rechazada")];
  const e=(red:any,o:any={})=>estadoDeRed(todas,red,{enlace,...o});
  a.deepEqual([e("linkedin").estado,e("linkedin").enlace,e("linkedin").puedePublicar],["publicada","https://example.test/li",false]);
  a.deepEqual([e("instagram").estado,e("instagram").puedePublicar],["pendiente",false]);
  a.deepEqual([e("tiktok").estado,e("tiktok").puedePublicar],["sin-conexion",true]);       // reintento tras configurar la cuenta
  a.deepEqual([e("threads").estado,e("threads").puedePublicar],["revisar",false]);         // resultado incierto: primero se comprueba
  a.deepEqual([e("youtube").estado,e("youtube").puedePublicar],["libre",true]);            // rechazada: la persona puede decidir publicarla
  a.deepEqual([e("facebook").estado,e("facebook").puedePublicar],["libre",true]);
  // apagada: botón cerrado con el motivo; una ya publicada sigue como publicada
  const ap=e("facebook",{apagada:true});a.deepEqual([ap.estado,ap.puedePublicar],["apagada",false]);a.match(ap.motivo!,/Facebook está apagada/);
  a.equal(e("linkedin",{apagada:true}).estado,"publicada");
  // marca de una publicación eliminada
  const em=e("facebook",{marcaEliminada:true});a.deepEqual([em.estado,em.puedePublicar],["eliminada",false]);a.match(em.motivo!,/no se envía de nuevo/);
  // revisión para varias redes que ofrece la red
  const multi=[reg("m","pendiente",{red:"Elegir red",retomable:true,destinos:[{id:"facebook",destino:"Página",texto:"t",manual:false}]})];
  a.deepEqual([estadoDeRed(multi,"facebook").estado,estadoDeRed(multi,"facebook").puedePublicar],["pendiente",false]);
  a.equal(estadoDeRed(multi,"youtube").puedePublicar,true);
  // misma red publicada con otro registro (redElegida)
  a.equal(estadoDeRed([reg("x","publicada",{red:"Facebook",redElegida:"facebook"})],"facebook").estado,"publicada");
  a.equal(yaPublicadaEn([reg("x","publicada",{red:"Facebook"})],"homura","facebook","v".repeat(64)),true);
  a.equal(yaPublicadaEn([reg("x","rechazada",{red:"Facebook"})],"homura","facebook","v".repeat(64)),false);
});

test("Facebook es una red de primera clase: nombre, tarjeta de destino, revisión para varias redes y apagado",async()=>{
  a.equal(NOMBRES_REDES_VIDEO.facebook,"Facebook");
  a.deepEqual(redesDePlantilla([{kind:"conn",op:"facebook.reel"},{kind:"notify",channel:"linkedin"}] as any),["linkedin","facebook"]);
  a.deepEqual(redesDePlantilla([{kind:"notify",channel:"linkedin",redesVideo:{instagram:"",tiktok:"",facebook:""}}] as any),["linkedin","instagram","tiktok","facebook"]);
  a.deepEqual(destinosBot({facebook:false,otra:false}),{facebook:false});
  a.deepEqual(destinosEfectivos(undefined,["facebook"]),{facebook:false});
  const cuentas=[{id:"meta1",name:"Meta Marca",service:"meta",ready:true,fields:{}}];
  const m=mundo(),w=motor(m);w.r.accounts={list:async()=>cuentas};
  w.step.redesVideo={instagram:"Reel",tiktok:"TikTok",facebook:"Texto para Facebook",cuentaFacebook:"meta1",paginaFacebook:"Mi página"};
  await a.rejects(w.exec(),RevisionPendiente);
  const p=m.r.lista()[0];
  a.deepEqual(p.destinos!.map(d=>d.id),["linkedin","instagram","tiktok","facebook"]);
  const fb=p.destinos!.find(d=>d.id==="facebook")!;a.equal(fb.texto,"Texto para Facebook");a.match(fb.destino,/Meta Marca/);a.match(fb.destino,/Mi página/);
  a.equal(p.carga.cuentaFacebook,"meta1");a.equal(p.carga.paginaFacebook,"Mi página");
  a.match(piezaHtml(p),/Aprobar y publicar en Facebook/);a.match(piezaHtml(p),/Facebook/);
  await m.r.vincular(p.id,true);
  a.equal((await m.r.decidir(p.id,true,"facebook")).red,"Facebook");
  // apagada para este bot: no se ofrece; sin cuenta Meta lista queda «revisar conexión»
  const n=mundo(),v=motor(n);v.r.accounts={list:async()=>cuentas};v.step.redesVideo={instagram:"Reel",tiktok:"T",facebook:"F"};v.bot.destinos={facebook:false};
  await a.rejects(v.exec(),RevisionPendiente);a.deepEqual(n.r.lista()[0].destinos!.map(d=>d.id),["linkedin","instagram","tiktok"]);
  const o=mundo(),x=motor(o);x.r.accounts={list:async()=>[]};x.step.redesVideo={instagram:"Reel",tiktok:"T",facebook:"F"};
  await a.rejects(x.exec(),RevisionPendiente);a.match(o.r.lista()[0].destinos!.find(d=>d.id==="facebook")!.destino,/revisar la cuenta Meta/);
});

function motorManual(m:ReturnType<typeof mundo>,pasos:any[],modo?:"revision"|"directo"){
  const w=motor(m,modo);
  const tpl={id:"plantilla",name:"Plantilla",steps:pasos};
  Object.assign(w.r,{tplOf:()=>tpl,store:{bot:()=>w.bot,resolveVars:async()=>({}),gruposCuentas:[]}});
  return w;
}
const lin={id:"li",kind:"notify",channel:"linkedin",title:"Publicar en LinkedIn",message:"x"};

test("publicar a mano: envía esa pieza a esa red con la tarjeta de la plantilla, aunque la corrida terminó, y no se repite",async()=>{
  const m=mundo(),w=motorManual(m,[lin],"revision");
  const origen=await publicadaEn(m,{red:"Instagram",stepId:"ig",runId:"run-vieja"});
  a.equal(await w.r.publicarEnRed(origen,"linkedin"),"Publicada en LinkedIn.");
  a.equal(w.enviados.length,1);
  a.equal(w.enviados[0].text,"Post completo\ncon enlace https://example.test");   // el texto de la pieza
  const hecha=m.r.lista().find(p=>p.red==="LinkedIn")!;
  a.equal(hecha.estado,"publicada");a.equal(hecha.runId,"run-vieja");   // queda en la misma ficha
  a.match(hecha.stepId,/principal\/manual\/li/);
  // segundo intento: ya publicada
  await a.rejects(w.r.publicarEnRed(origen,"linkedin"),/ya se publicó en LinkedIn/);a.equal(w.enviados.length,1);
  // eliminar su registro no la deja repetirse
  await m.r.eliminar(hecha.id);
  await a.rejects(w.r.publicarEnRed(origen,"linkedin"),/ya se publicó en LinkedIn/);a.equal(w.enviados.length,1);
});

test("publicar a mano: respeta redes apagadas, la protección contra doble envío y exige destino en la plantilla",async()=>{
  const m=mundo(),w=motorManual(m,[lin]);
  const origen=await publicadaEn(m,{red:"Instagram",stepId:"ig"});
  w.bot.destinos={linkedin:false};
  await a.rejects(w.r.publicarEnRed(origen,"linkedin"),/apagada/);a.equal(w.enviados.length,0);
  delete w.bot.destinos;
  ajustes["publicaciones.destinosApagados"]=["linkedin"];
  try{await a.rejects(w.r.publicarEnRed(origen,"linkedin"),/apagada/);}finally{delete ajustes["publicaciones.destinosApagados"];}
  a.equal(w.enviados.length,0);
  // la red que ya salió no se reenvía; sin tarjeta de esa red en la plantilla no se inventa un destino
  await a.rejects(w.r.publicarEnRed(origen,"instagram"),/ya se publicó en Instagram/);
  await a.rejects(w.r.publicarEnRed(origen,"facebook"),/no tiene un destino de Facebook/);
  // un envío con resultado incierto no se reintenta a mano
  const e=mundo([reg("err","error",{red:"LinkedIn",stepId:"x"}),reg("v","publicada",{red:"Instagram"})]);await e.r.cargar();
  const w2=motorManual(e,[lin]);await a.rejects(w2.r.publicarEnRed("v","linkedin"),/incierto/);a.equal(w2.enviados.length,0);
  // una pieza sin video (un bloqueo de conexión) no se publica; la que espera ajustes del juez SÍ (0.37.7: el juez aconseja, la persona decide)
  const j=mundo([reg("aj","sin-conexion")]);await j.r.cargar();await a.rejects(motorManual(j,[lin]).r.publicarEnRed("aj","linkedin"),/No encontré un video/);
});

test("0.37.7 · una pieza que espera ajustes del juez sale «tal como está» por «Publicar en una red» (con el texto que la persona escribió) y queda en la misma ficha",async()=>{
  const m=mundo(),w=motorManual(m,[lin],"revision");
  await m.r.mostrarAjustes({botId:"homura",bot:"Homura",runId:"run-aj",stepId:"principal/producir",tarjeta:"Producir",titulo:"Probing DNS"},"C:/media/video.mp4","Evidencia visual insuficiente.");
  const aj=m.r.lista().find(p=>p.estado==="ajustes")!;
  await m.r.guardarTexto(aj.id,"linkedin","Texto que escribí yo");
  a.equal(await w.r.publicarEnRed(aj.id,"linkedin"),"Publicada en LinkedIn.");
  a.equal(w.enviados.length,1);a.equal(w.enviados[0].text,"Texto que escribí yo");
  const hecha=m.r.lista().find(p=>p.red==="LinkedIn"&&p.estado==="publicada")!;
  a.equal(hecha.runId,"run-aj");a.equal(m.r.lista().find(p=>p.id===aj.id)?.estado,"ajustes","la pieza sigue esperando la decisión del juez: publicar una red no la resuelve");
  await a.rejects(w.r.publicarEnRed(aj.id,"linkedin"),/ya se publicó en LinkedIn/);a.equal(w.enviados.length,1);
});

// ---------------------------------------------------------------- ronda de correcciones tras QA (P1-P5)
test("P1: una incompleta o un error sin punto de control se resuelve con «sí se publicó» (enlace opcional) o «no se publicó»",async()=>{
  // «sí se publicó»: pasa a publicada, con el enlace si lo dio, y de ahí se puede eliminar
  const m=mundo([reg("in","incompleta",{resultado:'{"parcial":true}'}),reg("er","error")]);await m.r.cargar();
  await m.r.resolverIncierta("in",true,"https://www.linkedin.com/feed/update/1");
  const si=m.r.lista().find(p=>p.id==="in")!;
  a.equal(si.estado,"publicada");a.ok(si.publicadaEn);a.equal(JSON.parse(si.resultado!).enlace,"https://www.linkedin.com/feed/update/1");
  await m.r.resolverIncierta("er",true);a.equal(m.r.lista().find(p=>p.id==="er")!.estado,"publicada");   // sin enlace también
  await m.r.eliminar("er");a.equal(m.r.marcas().length,1);   // deja la marca para no reenviarla sola
  // un enlace que no es http(s) se rechaza y no cambia nada
  const x=mundo([reg("e2","error")]);await x.r.cargar();
  await a.rejects(x.r.resolverIncierta("e2",true,"javascript:alert(1)"),/http/);a.equal(x.r.lista()[0].estado,"error");
  // «no se publicó» sin punto de control: queda rechazada, eliminable y reintentable
  const n=mundo([reg("in","incompleta",{resultado:"{}"})]);await n.r.cargar();
  await n.r.resolverIncierta("in",false);
  const no=n.r.lista()[0];a.equal(no.estado,"rechazada");a.equal(puedeEliminar(no).ok,true);
  const e=estadoDeRed(n.r.lista(),"linkedin");a.equal(e.puedePublicar,true);a.equal(e.estado,"libre");
  await n.r.eliminar("in");a.equal(n.r.lista().length,0);
  // con punto de control el «no» conserva el camino viejo: vuelve a pendiente para revisarla
  const c=mundo([reg("er","error",{retomable:true})]);await c.r.cargar();await c.r.resolverIncierta("er",false);a.equal(c.r.lista()[0].estado,"pendiente");
  // una incompleta que SÍ se puede continuar no se cierra por aquí; y lo que ya no es incierto tampoco
  const k=mundo([reg("ik","incompleta",{retomable:true}),reg("ok","publicada")]);await k.r.cargar();
  await a.rejects(k.r.resolverIncierta("ik",true),/Continuar publicación/);await a.rejects(k.r.resolverIncierta("ok",false),/ya no tiene un resultado pendiente/);
});
test("P1: la ficha ofrece los dos botones para error e incompleta sin punto de control y deja reintentar a mano",async()=>{
  const mk=(estado:string,extra:object={})=>{const {carga:_c,huella:_h,...v}=reg("z",estado as never,extra);return v as never;};
  const html=piezaHtml(mk("incompleta"));
  a.match(html,/data-pub-was-sent="z"/);a.match(html,/data-pub-not-sent="z"/);a.match(html,/Revisé la red: sí se publicó/);a.match(html,/Revisé la red: no se publicó/);
  a.doesNotMatch(html,/Continuar publicación/);
  const conPunto=piezaHtml(mk("incompleta",{retomable:true}));a.match(conPunto,/Continuar publicación/);a.doesNotMatch(conPunto,/data-pub-was-sent/);
  a.match(piezaHtml(mk("error")),/data-pub-was-sent="z"/);
  // un error manual resuelto como «no se publicó» vuelve a ofrecer «Publicar» en su red (y publicarEnRed lo acepta)
  const hx=createHash("sha256").update("video-x").digest("hex"),medios=[{campo:"video",archivo:"C:/revisiones/v/0.mp4",tipo:"video" as const,hash:hx}];
  const m=mundo([reg("v","publicada",{red:"Instagram",resultado:'{"url":"https://example.test/p"}',medios}),reg("err","error",{red:"LinkedIn",stepId:"manual/li",runId:"ejecucion-1",medios})]);m.files.set("C:/revisiones/v/0.mp4","video-x");await m.r.cargar();
  await m.r.resolverIncierta("err",false);
  a.equal(estadoDeRed(m.r.lista(),"linkedin").puedePublicar,true);
  const w=motorManual(m,[lin]);a.equal(await w.r.publicarEnRed("v","linkedin"),"Publicada en LinkedIn.");a.equal(w.enviados.length,1);
});
test("P2: una red sin destino en el bot sale sin botón de publicar y con su motivo",()=>{
  const base=[reg("v","publicada",{red:"Instagram"})];
  const e=estadoDeRed(base,"facebook",{sinDestino:true});
  a.equal(e.estado,"sin-destino");a.equal(e.puedePublicar,false);a.equal(e.motivo,"Este bot no tiene un destino de Facebook: agrégalo en su plantilla o en Destinos activos.");
  a.equal(estadoDeRed(base,"facebook",{sinDestino:false}).puedePublicar,true);
  a.equal(estadoDeRed(base,"instagram",{sinDestino:true}).estado,"publicada");   // lo ya publicado manda
});
test("P3: el cuadro de «Publicar en una red» habla del video de la pieza y nombra la cuenta",()=>{
  const t=textoPublicarEn({red:"linkedin",pieza:"Mi pieza",bot:"Homura",cuenta:"Perfil propio",texto:"Hola"});
  a.equal(t.mensaje,"Vas a publicar de verdad en LinkedIn");a.match(t.detalle,/el video de esta pieza a la cuenta «Perfil propio» de LinkedIn/);a.doesNotMatch(t.detalle,/aprobado/);a.match(t.detalle,/Texto: Hola/);
  a.match(textoPublicarEn({red:"tiktok",pieza:"P",bot:"B"}).detalle,/la cuenta de TikTok que tiene el bot en su plantilla/);
  a.match(textoPublicarEn({red:"tiktok",pieza:"P",bot:"B",texto:"x".repeat(400)}).detalle,/x{280}…/);
});
test("P4: el borrado de copias solo acepta ids UUID y un fallo se registra en vez de callarse",async()=>{
  for(const mal of ["",".","..","../x","a/b","a\\b","abc",undefined,null,42])a.equal(esIdPublicacion(mal),false,String(mal));
  a.equal(esIdPublicacion("0f8fad5b-d9cb-469f-a165-70867728950e"),true);
  const fs=await import("node:fs/promises"),os=await import("node:os"),path=await import("node:path");
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pub-borrar-")),io=archivoRevisiones(dir);
  const id="0f8fad5b-d9cb-469f-a165-70867728950e",carp=path.join(dir,id);await fs.mkdir(carp);await fs.writeFile(path.join(carp,"0.mp4"),"x");
  await a.rejects(io.borrar!("..",[],true),/inválido/);await a.rejects(io.borrar!(".",[],true),/inválido/);await a.rejects(io.borrar!("",[],true),/inválido/);
  await fs.access(dir);   // la carpeta raíz sigue ahí
  await io.borrar!(id,[path.join(carp,"0.mp4")],true);await a.rejects(fs.access(carp));
  await fs.rm(dir,{recursive:true,force:true});
  // al eliminar con el borrado fallando, el registro se quita y el error se registra
  const avisos:string[]=[],mm=mundo([reg("z","rechazada")]);mm.io.borrar=async()=>{throw new Error("EBUSY");};
  const r=new RevisionesPublicacion(mm.io,()=>{},m=>avisos.push(m));await r.cargar();await r.eliminar("z");
  a.equal(r.lista().length,0);a.equal(avisos.length,1);a.match(avisos[0],/EBUSY/);
});
test("P5: la marca de eliminada sale de yaPublicadaEn; la aprobación y el envío la respetan",async()=>{
  const h="v".repeat(64),marca=reg("m","publicada",{red:"Instagram",eliminada:true}),viva=reg("p","publicada",{red:"Instagram"});
  a.equal(marcaEliminadaEn([marca],"homura","instagram",h),true);
  a.equal(marcaEliminadaEn([viva],"homura","instagram",h),false);   // solo cuentan las marcas, no lo publicado que sigue en la bandeja
  a.equal(marcaEliminadaEn([marca],"otro","instagram",h),false);a.equal(marcaEliminadaEn([marca],"homura","linkedin",h),false);
  const m=mundo();const id=await publicadaEn(m,{red:"LinkedIn"});await m.r.eliminar(id);
  await a.rejects(m.r.preparar(borrador()),/ya se publicó en LinkedIn \(se eliminó su registro\)/);
});
test("rediseño de la ficha: devolver al juez rechaza lo pendiente y deja la nota; el texto por canal se guarda sin tocar la huella",async()=>{
  const m=mundo([reg("p","pendiente",{retomable:true}),reg("q","publicada",{red:"Instagram"}),reg("z","pendiente",{runId:"otra"})]);await m.r.cargar();
  await a.rejects(m.r.devolverAlJuez(["p"],"   ","persona"),/Escribe qué quieres que evalúe el juez/);
  await m.r.devolverAlJuez(["p","q"],"Revisa la escena 3","persona");
  const [p,q,z]=["p","q","z"].map(id=>m.r.lista().find(x=>x.id===id)!);
  a.equal(p.estado,"rechazada");a.equal(p.motivo,"Devuelta al juez: no se publicó.");a.equal(q.estado,"publicada");a.equal(z.estado,"pendiente");
  a.deepEqual([p.devuelta?.texto,p.devuelta?.origen,q.devuelta?.texto],["Revisa la escena 3","persona","Revisa la escena 3"]);
  a.deepEqual(m.r.notasPendientes("homura").notas,["Revisa la escena 3"]);   // por BOT: una corrida nueva la ve
  await m.r.marcarNotasLeidas(m.r.notasPendientes("homura").ids,"run-2");a.deepEqual(m.r.notasPendientes("homura").notas,[]);   // entregada: no se repite
  a.equal(m.r.lista().find(x=>x.id==="p")!.devuelta!.leida!.runId,"run-2");
  await a.rejects(m.r.devolverAlJuez(["no-existe"],"x","juez"),/No encontré/);
  const huella=m.r.lista().find(x=>x.id==="q")!;
  await m.r.guardarTexto("q","tiktok","  Texto para TikTok  ");
  a.deepEqual(m.r.lista().find(x=>x.id==="q")!.textos,{tiktok:"Texto para TikTok"});
  await m.r.guardarTexto("q","tiktok","");a.equal(m.r.lista().find(x=>x.id==="q")!.textos,undefined);
  await a.rejects(m.r.guardarTexto("q","myspace" as never,"x"),/no existe/);
  a.equal(m.r.lista().find(x=>x.id==="q")!.texto,huella.texto);   // el texto revisado del registro no cambia
});

test("A3: las notas son por bot, pendientes hasta que un juez las recibe; las fallas del juez no vuelven como nota de persona",async()=>{
  const m=mundo([reg("p","pendiente"),reg("q","publicada")]);await m.r.cargar();
  await m.r.devolverAlJuez(["p"],"Mira el final","persona");
  await m.r.devolverAlJuez(["q"],"Escena 3 (visual): el sujeto casi no se mueve General (voz): suena baja","juez");
  const n=m.r.notasPendientes("homura");
  a.deepEqual(n.notas,["Mira el final"]);a.equal(n.fallas.length,1);a.equal(n.ids.length,2);
  const fs=fallasDeAjustes(n.fallas);
  a.deepEqual(fs.map(f=>[f.donde.escena,f.donde.campo,f.responsable]),[[3,"visual","animador"],[undefined,"voz","escenas"]]);
  await m.r.marcarNotasLeidas(n.ids,"run-9");
  a.deepEqual(m.r.notasPendientes("homura"),{ids:[],idsNotas:[],notas:[],fallas:[]});
});
test("A2/seguridad#1: textoDeCanal compartido y pieza de otra marca rechazada antes de enviar",async()=>{
  a.equal(textoDeCanal({texto:"base",textos:{tiktok:"editado"},destinos:[{id:"tiktok",texto:"plantilla"} as any]},"tiktok"),"editado");
  a.equal(textoDeCanal({texto:"base",destinos:[{id:"tiktok",texto:"plantilla"} as any]},"tiktok"),"plantilla");
  a.equal(textoDeCanal({texto:"base"},"tiktok"),"base");
  a.equal(conflictoDeMarca({marcaId:"A",marcaNombre:"Marca A"},{id:"A",nombre:"Marca A"}),undefined);
  a.equal(conflictoDeMarca({},{id:"B",nombre:"B"}),undefined);
  a.match(conflictoDeMarca({marcaId:"A",marcaNombre:"Marca A"},{id:"B",nombre:"Marca B"})!,/se preparó para la marca «Marca A»; el bot ahora es de la marca «Marca B»/);
  const m=mundo(),w=motorManual(m,[lin],"revision");
  const id=await publicadaEn(m,{red:"Instagram",stepId:"ig",runId:"r1",marcaId:"A",marcaNombre:"Marca A"});
  Object.assign(w.bot,{grupoCuentas:"B"});
  Object.assign(w.r.store,{gruposCuentas:[{id:"B",nombre:"Marca B",cuentas:{}}]});
  await a.rejects(w.r.publicarEnRed(id,"linkedin"),/se preparó para la marca «Marca A»; el bot ahora es de la marca «Marca B»/);
  a.equal(w.enviados.length,0);
});
test("A4: una marca archivada no arranca corridas (horario, disparador ni manual) ni responde u oculta comentarios",async()=>{
  const m=mundo(),w=motorManual(m,[lin],"revision");
  Object.assign(w.bot,{grupoCuentas:"M"});
  Object.assign(w.r.store,{gruposCuentas:[{id:"M",nombre:"Archivada",cuentas:{},archivada:true}]});
  for(const t of ["cron","folder","webhook","manual"])await w.r.run("homura",{type:t} as any);   // si pasara el corte tocaría `running` (no existe en este doble) y fallaría
  a.equal((w.r as any).marcaArchivada(w.bot),"Archivada");
  await a.rejects(w.r.exec(w.bot,{id:"c",kind:"conn",title:"Responder",op:"facebook.responder_comentario"} as any,w.ctx),/archivada/);
  await a.rejects(w.r.exec(w.bot,{id:"c",kind:"conn",title:"Ocultar",op:"instagram.ocultar_comentario"} as any,w.ctx),/archivada/);
});

// ---------------------------------------------------------------- 2026-11-28 ronda 2
test("N1: «Editar el video» rechaza una pieza de otra marca (o archivada) ANTES de juzgar o publicar, con el motivo de siempre",async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"pradera-edit-"));
  fs.writeFileSync(path.join(dir,"video.mp4"),"v1");fs.writeFileSync(path.join(dir,"produccion.json"),JSON.stringify({video:"video.mp4"}));
  const hash=createHash("sha256").update("v1").digest("hex");
  const m=mundo([reg("a","ajustes",{runId:"r1",marcaId:"A",marcaNombre:"Marca A",medios:[{campo:"video",archivo:"x/0.mp4",tipo:"video",hash}]})]);await m.r.cargar();
  const w=motorManual(m,[{id:"d",kind:"director",op:"produccion",serie:"homura-noticias",title:"Producir"},{id:"n",kind:"notify",channel:"linkedin",title:"Enviar",redesVideo:{instagram:"x",tiktok:"x"}}],"juez" as any);
  Object.assign(w.r,{notifier:{},ciclosReady:Promise.resolve()});
  Object.assign(w.bot,{grupoCuentas:"B"});Object.assign(w.r.store,{gruposCuentas:[{id:"B",nombre:"Marca B",cuentas:{}}]});
  const nuevo=path.join(dir,"corregido.mp4");fs.writeFileSync(nuevo,"v2");
  await a.rejects(w.r.revisarEdicionVisual(nuevo,"texto"),/se preparó para la marca «Marca A»; el bot ahora es de la marca «Marca B»/);
  Object.assign(w.r.store,{gruposCuentas:[{id:"A",nombre:"Marca A",cuentas:{},archivada:true}]});Object.assign(w.bot,{grupoCuentas:"A"});
  await a.rejects(w.r.revisarEdicionVisual(nuevo,"texto"),/Marca A.*archivada/);
  a.equal(w.enviados.length,0);fs.rmSync(dir,{recursive:true,force:true});
});

test("N3: «Aceptar y publicar igual» deja cada canal pendiente de aprobación también en modo «directo», y el cuadro lo promete tal cual",async()=>{
  const {TEXTO_ACEPTAR_PIEZA}=await import("../src/publicaciones");
  a.match(TEXTO_ACEPTAR_PIEZA.detalle,/cada canal queda pendiente de tu aprobación, uno por uno, aunque el bot esté en modo «directo»/);
  // sin aceptar: el modo directo publica sin cola
  const d=mundo(),sin=motor(d,"directo");await sin.exec();a.equal(sin.enviados.length,1);
  // la tarjeta de producción en modo «aceptar» marca el contexto: lo que sigue en esa corrida queda en revisión por canal
  const z=motor(mundo(),"directo"),ctxA:any={steps:{prod:{video:"C:/media/video.mp4",motivoRevision:"obs"}},publicacionRunId:"run-real"};
  Object.assign(z.r,{ciclos:{ver:()=>undefined,cerrar:async()=>undefined}});
  const salida=await z.r.aceptarPieza(z.bot,{id:"prod",saveAs:"prod"},ctxA);a.equal(ctxA.revisionPorCanal,true);a.equal(salida.listoRevision,true);a.equal(salida.aceptadaPorPersona,true);
  // aceptada por la persona: el MISMO bot en «directo» retiene y no envía hasta que la persona apruebe ese canal
  const m=mundo(),w=motor(m,"directo");w.ctx.revisionPorCanal=true;
  await a.rejects(w.exec(),RevisionPendiente);a.equal(w.enviados.length,0);a.equal(m.r.lista()[0].estado,"pendiente");
  // y un clic de la persona en una red concreta (envío manual) sigue enviando
  const e=mundo(),x=motor(e,"directo");x.ctx.revisionPorCanal=true;x.ctx.envioManual={red:"linkedin"};await x.exec();a.equal(x.enviados.length,1);
});
test("LinkedIn en bot sin marca: la ficha (canalesDeBot) y el envío (publicarVideoElegido) leen la conexión con la MISMA regla; sin notificador el envío no revienta, marca «falta conexión»",async()=>{
  const m=mundo(),w=motorManual(m,[lin],"revision");
  Object.assign(w.r,{notifier:undefined,accounts:{list:async()=>[],get:()=>undefined,linkedin:()=>{throw new Error("no debería consultarse");}},cancelled:new Set(),destinosDe:()=>({})});
  const ficha=(await w.r.canalesDeBot(w.bot)).linkedin;
  a.equal(ficha.listo,false);
  const s:any={id:"n",kind:"notify",channel:"linkedin",title:"Enviar",redesVideo:{instagram:"x",tiktok:"x"}};
  m.files.set("C:/media/video.mp4","video-original");
  await a.rejects(w.r.publicarVideoElegido(w.bot,s,w.ctx,{message:"hola",video:"C:/media/video.mp4",videoTitle:"T"},[{campo:"video",archivo:"C:/media/video.mp4",tipo:"video"}]),RevisionPendiente);
  const pieza=m.r.lista().at(-1)!;
  a.match(pieza.destinos!.find(d=>d.id==="linkedin")!.destino,/falta conexión/,"el envío dice lo mismo que la ficha: LinkedIn sin conexión");
});

test("0.37.15 Instagram parte apagado de fábrica: por id, sin pisar la decisión de la persona, sin apagar un bot de LinkedIn entero",()=>{
  const bots=[{id:"a1",name:"Homura",destinos:undefined},{id:"b2",name:"Otra"},{id:"c3",name:"Elegido",destinos:{instagram:false,tiktok:false}},{id:"d4",name:"Lunita",destinos:{linkedin:false}}] as any[];
  const r=apagarDestinosDeFabrica(bots);
  a.deepEqual(r.ids,["a1","b2","d4"],"cambia solo los que no tenían decisión sobre Instagram, elegidos por id");
  a.deepEqual(r.bots[0].destinos,{instagram:false});a.deepEqual(r.bots[3].destinos,{linkedin:false,instagram:false});
  a.equal(r.bots[2],bots[2],"el que ya tenía Instagram apagado queda idéntico");a.equal(bots[0].destinos,undefined,"la lista original no se muta");
  a.deepEqual(apagarDestinosDeFabrica(r.bots).ids,[],"segunda pasada: nada que cambiar");
  a.deepEqual(destinosDeBotNuevo(undefined),{instagram:false});a.deepEqual(destinosDeBotNuevo({tiktok:false}),{tiktok:false,instagram:false});
  // «sin redes activas» = TODAS las de su plantilla apagadas: un bot de LinkedIn+YouTube con Instagram apagado SÍ publica
  a.equal(sinRedesActivas({instagram:false},["linkedin","instagram","youtube"]),false);
  a.equal(sinRedesActivas({instagram:false},["instagram"]),true);
  a.equal(sinRedesActivas({instagram:false,linkedin:false},["linkedin","instagram"]),true);
  a.equal(sinRedesActivas(undefined,["linkedin"]),false);a.equal(sinRedesActivas({instagram:false},[]),true,"sin plantilla conocida: el criterio de siempre");
});
test("0.37.15 la bandeja no muestra lo pendiente, con error o sin conexión de una red apagada; lo publicado y las demás redes quedan",()=>{
  const reg=(id:string,botId:string,red:string,estado:string,extra:any={})=>({id,botId,red,estado,medios:[],...extra}) as any;
  const items=[reg("1","b","Instagram","pendiente",{redElegida:"instagram"}),reg("2","b","Instagram","error",{redElegida:"instagram"}),reg("3","b","Instagram","sin-conexion"),reg("4","b","Instagram","publicada",{redElegida:"instagram"}),
    reg("5","b","TikTok","pendiente",{redElegida:"tiktok"}),reg("6","otro","Instagram","pendiente",{redElegida:"instagram"}),
    reg("7","b","Elegir red","pendiente",{destinos:[{id:"instagram"},{id:"tiktok"}]}),reg("8","b","Elegir red","pendiente",{destinos:[{id:"instagram"}]})];
  const r=sinRedesApagadas(items,id=>id==="b"?{instagram:false}:undefined);
  a.deepEqual(r.map((x:any)=>x.id),["4","5","6","7"],"fuera 1, 2, 3 y 8 (solo Instagram); queda lo publicado, TikTok, otro bot y la revisión con TikTok");
  a.deepEqual((r.find((x:any)=>x.id==="7") as any).destinos.map((d:any)=>d.id),["tiktok"]);a.equal((r.find((x:any)=>x.id==="7") as any).destino,"TikTok");
  a.equal((items[6] as any).destinos.length,2,"el registro original no se toca");
  a.equal(sinRedesApagadas(items,()=>undefined).length,8,"sin apagadas no se quita nada");
  a.equal(sinRedesApagadas(items,()=>({instagram:true})).length,8,"una red encendida vuelve a verse (se calcula al mostrar)");
});
