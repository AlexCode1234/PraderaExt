import { strict as a } from "node:assert";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clienteYoutube, idVideoYoutube, youtubeApi } from "../src/runner/youtube";
import { esPublicacion } from "../src/publicaciones";
import { CONN_WRITES } from "../src/services";
import { validateFlow } from "../src/agent/contract";
import { readFileSync } from "node:fs";

const id="aB27x_REJm4";
const cuenta={client:JSON.stringify({installed:{client_id:"fake.apps.googleusercontent.com",client_secret:"local-double"}}),refreshToken:"local-double"};
const canal={id:"canal-homura",snippet:{title:"TuCanal"},contentDetails:{relatedPlaylists:{uploads:"lista-propia"}}};
const resp=(result:unknown)=>new Response(JSON.stringify(result));

test("YouTube valida OAuth y limita las escrituras al circuito de revisión",()=>{
  a.equal(clienteYoutube(cuenta.client).client_id,"fake.apps.googleusercontent.com");
  a.throws(()=>clienteYoutube('{"web":{}}'),/Aplicación de escritorio/);
  for(const op of ["youtube.publicar","youtube.responder_comentario"]){
    a.ok(CONN_WRITES.has(op));
    a.ok(esPublicacion({kind:"conn",op,id:"r",title:"Revisión"}));
  }
});

test("YouTube lee el canal autorizado, métricas y una página de comentarios",async()=>{
  const history:string[]=[];
  const request:typeof fetch=async (url,init)=>{
    const u=new URL(String(url));history.push(u.pathname);
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    a.equal((init?.headers as Record<string,string>).Authorization,"Bearer local-access");
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.endsWith("/playlistItems")){a.equal(u.searchParams.get("playlistId"),"lista-propia");return resp({items:[{contentDetails:{videoId:id}}]});}
    if(u.pathname.endsWith("/videos"))return resp({items:[{id,snippet:{title:"Tema",publishedAt:"ayer"},statistics:{viewCount:"120",commentCount:"1"}}]});
    if(u.pathname.endsWith("/commentThreads")){
      a.equal(u.searchParams.get("videoId"),id);a.equal(u.searchParams.get("pageToken"),"anterior");
      return resp({items:[{snippet:{totalReplyCount:0,topLevelComment:{id:"comentario-1",snippet:{textDisplay:"¿Cómo funciona?",publishedAt:"ayer",likeCount:3}}}}],nextPageToken:"otra"});
    }
    throw new Error("Ruta inesperada");
  };
  a.equal(idVideoYoutube(`https://www.youtube.com/shorts/${id}`),id);
  a.equal(idVideoYoutube(`https://www.youtube.com.ejemplo.test/watch?v=${id}`),"");
  const videos=await youtubeApi("youtube.videos",cuenta,canal.id,{},p=>p,request);
  a.deepEqual(videos,[{id,titulo:"Tema",publicado:"ayer",url:`https://www.youtube.com/watch?v=${id}`,vistas:120,comentarios:1,meGusta:null}]);
  const hilos=await youtubeApi("youtube.comentarios",cuenta,canal.id,{video:`https://youtu.be/${id}`,cursor:"anterior"},p=>p,request);
  a.deepEqual(hilos,{filas:[{id:"comentario-1",video:id,texto:"¿Cómo funciona?",publicado:"ayer",meGusta:3,respuestas:0}],siguiente:"otra"});
  await a.rejects(youtubeApi("youtube.comentarios",cuenta,"otro-canal",{video:id},p=>p,request),/otro canal/);
  a.equal(history.filter(x=>x.endsWith("/commentThreads")).length,1);
});

test("YouTube transmite solo el MP4 revisado a Google y devuelve la visibilidad real",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"pradera-yt-unit-")), video=join(dir,"aprobado.mp4");
  const clip=Buffer.from("mp4 de prueba");
  await writeFile(video,clip);
  let put=0;
  const request:typeof fetch=async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(o?.method==="POST"){
      a.equal(JSON.parse(String(o.body)).status.privacyStatus,"private");
      return new Response("{}",{headers:{location:"https://www.googleapis.com/upload/youtube/v3/videos?upload_id=local"}});
    }
    if(u.pathname.endsWith("/videos")&&o?.method!=="PUT")return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:"private"},processingDetails:{processingStatus:"succeeded"}}]});
    a.equal(o?.method,"PUT");put++;
    a.deepEqual(Buffer.from(await new Response(o!.body).arrayBuffer()),clip);
    return resp({id,status:{privacyStatus:"private"}});
  };
  try {
    const r=await youtubeApi("youtube.publicar",cuenta,canal.id,{video,titulo:"Publicado bajo revisión"},p=>p,request);
    a.deepEqual(r,{id,url:`https://www.youtube.com/watch?v=${id}`,estado:"processed",privacidad:"private",publicado:false,motivo:"La visibilidad verificada es private.",continuacion:"Elige publicar de nuevo cuando la visibilidad deseada esté confirmada."});a.equal(put,1);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test("youtube.publicar_existente actualiza privacidad sin volver a subir bytes y verifica la respuesta",async()=>{
  let update=0, uploads=0, reads=0;
  const request:typeof fetch=async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.endsWith("/videos")&&o?.method==="PUT"){
      update++;a.equal(u.searchParams.get("part"),"status");
      a.deepEqual(JSON.parse(String(o.body)),{id,status:{privacyStatus:"public"}});
      return resp({id,status:{privacyStatus:"public"}});
    }
    if(u.pathname.endsWith("/videos")){reads++;return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:"public"},processingDetails:{processingStatus:"succeeded"}}]});}
    if(u.pathname.includes("/upload/"))uploads++;
    throw new Error(`Ruta inesperada ${u.pathname}`);
  };
  const r=await youtubeApi("youtube.publicar_existente",cuenta,canal.id,{video:`https://youtu.be/${id}`,privacidad:"public"},p=>p,request);
  a.deepEqual(r,{id,url:`https://www.youtube.com/watch?v=${id}`,estado:"processed",privacidad:"public",publicado:true});
  a.equal(update,1);a.equal(uploads,0);a.equal(reads,2);
});

test("YouTube rechaza videos de canal ajeno y conserva estados no publicados",async()=>{
  let updates=0;
  const build=(video:unknown)=>async(url:RequestInfo|URL,o?:RequestInit)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.endsWith("/videos")&&o?.method==="PUT"){updates++;return resp({});}
    if(u.pathname.endsWith("/videos"))return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:"private"},processingDetails:{processingStatus:video}}]});
    throw new Error("Ruta inesperada");
  };
  await a.rejects(youtubeApi("youtube.estado",cuenta,canal.id,{video:id},p=>p,async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    return resp({items:[{id,snippet:{channelId:"canal-ajeno"},status:{privacyStatus:"public"},processingDetails:{processingStatus:"succeeded"}}]});
  }),/no pertenece al canal/);
  const processing=await youtubeApi("youtube.publicar_existente",cuenta,canal.id,{video:id,privacidad:"public"},p=>p,build("processing"),{now:()=>0,wait:async()=>{},maxAttempts:1,pollIntervalMs:0,maxWaitMs:0});
  a.deepEqual(processing,{id,url:`https://www.youtube.com/watch?v=${id}`,estado:"processing",privacidad:"private",publicado:false,motivo:"YouTube aún procesa el video.",continuacion:"Vuelve a consultar youtube.estado antes de publicarlo."});
  a.equal(updates,0);
  const clockCalls:number[]=[];
  const failed=await youtubeApi("youtube.publicar_existente",cuenta,canal.id,{video:id},p=>p,build("failed"),{wait:async ms=>{clockCalls.push(ms);},maxAttempts:2,pollIntervalMs:0});
  a.equal((failed as {publicado:boolean}).publicado,false);a.equal((failed as {estado:string}).estado,"failed");a.equal(updates,0);a.deepEqual(clockCalls,[]);
});

test("YouTube devuelve ID y privacidad verificada tras rechazo de publicación",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"pradera-yt-private-")),video=join(dir,"clip.mp4");
  await writeFile(video,Buffer.from("clip"));
  let put=0;
  const request:typeof fetch=async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.includes("/upload/")&&o?.method==="POST")return new Response("{}",{headers:{location:"https://www.googleapis.com/upload/youtube/v3/videos?upload_id=local"}});
    if(u.pathname.includes("/upload/")&&o?.method==="PUT"){put++;return resp({id,status:{privacyStatus:"private"}});}
    if(u.pathname.endsWith("/videos"))return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:"private"},processingDetails:{processingStatus:"succeeded"}}]});
    throw new Error("Ruta inesperada");
  };
  try {
    const r=await youtubeApi("youtube.publicar",cuenta,canal.id,{video,titulo:"Clip",privacidad:"public"},p=>p,request);
    a.equal((r as {id:string}).id,id);a.equal((r as {publicado:boolean}).publicado,false);a.equal((r as {privacidad:string}).privacidad,"private");a.equal(put,1);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test("YouTube conserva el ID cuando videos.update rechaza publicar y expone privacidad real",async()=>{
  let puts=0,reads=0;
  const request:typeof fetch=async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.endsWith("/videos")&&o?.method==="PUT"){puts++;return new Response(JSON.stringify({error:{errors:[{reason:"forbiddenPrivacySetting"}]}}),{status:403});}
    if(u.pathname.endsWith("/videos")){reads++;return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:"private"},processingDetails:{processingStatus:"succeeded"}}]});}
    throw new Error("Ruta inesperada");
  };
  const r=await youtubeApi("youtube.publicar_existente",cuenta,canal.id,{video:id,privacidad:"public"},p=>p,request) as {id:string;publicado:boolean;privacidad:string;motivo:string};
  a.equal(r.id,id);a.equal(r.publicado,false);a.equal(r.privacidad,"private");a.match(r.motivo,/rechazó/);a.equal(puts,1);a.equal(reads,2);
});

test("youtube.publicar_existente espera procesamiento y actualiza solo tras success",async()=>{
  let reads=0,updates=0,time=0;
  const request:typeof fetch=async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.endsWith("/videos")&&o?.method==="PUT"){updates++;return resp({id,status:{privacyStatus:"public"}});}
    if(u.pathname.endsWith("/videos")){
      reads++;
      const status=reads===1||reads===2?"processing":"succeeded";
      return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:status==="succeeded"?"public":"private"},processingDetails:{processingStatus:status}}]});
    }
    throw new Error("Ruta inesperada");
  };
  const r=await youtubeApi("youtube.publicar_existente",cuenta,canal.id,{video:id,privacidad:"public"},p=>p,request,{now:()=>time,wait:async ms=>{time+=ms;},maxAttempts:5,pollIntervalMs:5,maxWaitMs:100}) as {id:string;estado:string;publicado:boolean};
  a.equal(r.id,id);a.equal(r.estado,"processed");a.equal(r.publicado,true);a.equal(reads,4);a.equal(updates,1);a.equal(time,5);
});

test("youtube.publicar_existente cancela el sondeo sin PUT y conserva el ID",async()=>{
  let reads=0,updates=0,checks=0,time=0;
  const request:typeof fetch=async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.endsWith("/videos")&&o?.method==="PUT"){updates++;return resp({id,status:{privacyStatus:"public"}});}
    if(u.pathname.endsWith("/videos")){reads++;return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:"private"},processingDetails:{processingStatus:"processing"}}]});}
    throw new Error("Ruta inesperada");
  };
  const r=await youtubeApi("youtube.publicar_existente",cuenta,canal.id,{video:id,privacidad:"public"},p=>p,request,{now:()=>time,wait:async ms=>{time+=ms;},maxAttempts:60,pollIntervalMs:5,maxWaitMs:300_000,shouldStop:()=>++checks>=4}) as {id:string;estado:string;publicado:boolean;motivo:string};
  a.equal(r.id,id);a.equal(r.estado,"processing");a.equal(r.publicado,false);a.match(r.motivo,/canceló/);a.equal(reads,3);a.equal(updates,0);a.equal(time,5);
});

test("YouTube espera procesamiento con reloj inyectado y conserva ID si sigue pendiente",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"pradera-yt-pending-")),video=join(dir,"clip.mp4");
  await writeFile(video,Buffer.from("clip"));
  let time=0,reads=0,puts=0;
  const request:typeof fetch=async(url,o)=>{
    const u=new URL(String(url));
    if(u.hostname==="oauth2.googleapis.com")return resp({access_token:"local-access"});
    if(u.pathname.endsWith("/channels"))return resp({items:[canal]});
    if(u.pathname.includes("/upload/")&&o?.method==="POST")return new Response("{}",{headers:{location:"https://www.googleapis.com/upload/youtube/v3/videos?upload_id=local"}});
    if(u.pathname.includes("/upload/")&&o?.method==="PUT"){puts++;return resp({id,status:{privacyStatus:"public"}});}
    if(u.pathname.endsWith("/videos")){reads++;return resp({items:[{id,snippet:{channelId:canal.id},status:{privacyStatus:"public"},processingDetails:{processingStatus:"processing"}}]});}
    throw new Error("Ruta inesperada");
  };
  try {
    const r=await youtubeApi("youtube.publicar",cuenta,canal.id,{video,titulo:"Pendiente",privacidad:"public"},p=>p,request,{now:()=>time,wait:async ms=>{time+=ms;},maxAttempts:3,pollIntervalMs:5,maxWaitMs:10}) as {id:string;estado:string;publicado:boolean;continuacion:string};
    a.equal(r.id,id);a.equal(r.estado,"processing");a.equal(r.publicado,false);a.match(r.continuacion,/youtube.estado/);a.equal(reads,3);a.equal(puts,1);a.equal(time,10);
  } finally {await rm(dir,{recursive:true,force:true});}
});
