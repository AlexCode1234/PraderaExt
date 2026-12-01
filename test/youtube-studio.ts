import { strict as a } from "node:assert";
import { test } from "node:test";
import { composeOnPage, evidenciaPublicacionSocial, evidenciaYoutubeStudio, publicarYoutubeStudio, REDES, type YoutubeStudioActions, type YoutubeStudioOpts } from "../src/runner/social";

const opciones:YoutubeStudioOpts={file:"clip.mp4",title:"Homura en Pradera",description:"Una prueba",privacy:"public",madeForKids:false,publish:true};
function doble(confirm:YoutubeStudioActions["confirm"] = async()=>({success:true,id:"aB27x_REJm4",url:"https://www.youtube.com/watch?v=aB27x_REJm4"})){
  const pasos:string[]=[];
  const actions:YoutubeStudioActions={
    openUpload:async()=>{pasos.push("abrir");},upload:async f=>{a.equal(f,opciones.file);pasos.push("subir");},
    title:async v=>{a.equal(v,opciones.title);pasos.push("titulo");},description:async v=>{a.equal(v,opciones.description);pasos.push("descripcion");},
    audience:async v=>{a.equal(v,false);pasos.push("audiencia:false");},next:async()=>{pasos.push("siguiente");},
    openVisibility:async()=>{pasos.push("abrir-visibilidad");return "wizard";},
    privacy:async v=>{a.equal(v,"public");pasos.push("visibilidad:public");},publish:async()=>{pasos.push("publicar");},
    save:async()=>{pasos.push("guardar");},
    confirm:async()=>{pasos.push("confirmar");return confirm();},
  };
  return {actions,pasos};
}

test("REDES publica compositor de Threads y wizard de YouTube Studio",()=>{
  a.equal(REDES.youtube.nombre,"YouTube Studio");a.equal(REDES.youtube.url,"https://studio.youtube.com/");
  a.equal(REDES.threads.nombre,"Threads");a.equal(REDES.threads.url,"https://www.threads.com/");
});

test("Youtube Studio ordena el upload, metadatos, audiencia, pantallas, privacidad y confirmación",async()=>{
  const d=doble(),result=await publicarYoutubeStudio(d.actions,opciones);
  a.deepEqual(d.pasos,["abrir","subir","titulo","descripcion","audiencia:false","siguiente","siguiente","siguiente","visibilidad:public","publicar","confirmar"]);
  a.deepEqual(result,{success:true,id:"aB27x_REJm4",url:"https://www.youtube.com/watch?v=aB27x_REJm4"});
});

test("YouTube Studio no declara éxito cuando falta confirmación visible final",async()=>{
  const d=doble(async()=>({success:false,id:"aB27x_REJm4"}));
  const result=await publicarYoutubeStudio(d.actions,opciones);
  a.equal(result.success,false);a.equal(result.id,"aB27x_REJm4");a.ok(!d.pasos.includes("resultado publicado"));
});

test("YouTube Studio reconoce URL visible de Shorts además de watch",()=>{
  a.deepEqual(evidenciaYoutubeStudio("Video publicado",["https://www.youtube.com/shorts/7x-to-dwREM"]),{success:true,id:"7x-to-dwREM",url:"https://www.youtube.com/shorts/7x-to-dwREM"});
  a.deepEqual(evidenciaYoutubeStudio("Video publicado",["https://www.youtube.com/watch?v=7x-to-dwREM"]),{success:true,id:"7x-to-dwREM",url:"https://www.youtube.com/watch?v=7x-to-dwREM"});
  a.deepEqual(evidenciaYoutubeStudio("",["https://youtu.be/7x-to-dwREM"]),{success:false,id:"7x-to-dwREM",url:"https://youtu.be/7x-to-dwREM"});
});

test("Reanudar video existente salta la carga de archivo",async()=>{
  const d=doble();
  const result=await publicarYoutubeStudio(d.actions,{...opciones,file:"",resumeExisting:true});
  a.equal(result.success,true);a.ok(!d.pasos.includes("abrir"));a.ok(!d.pasos.includes("subir"));
  const noId=await composeOnPage({red:"youtube",profile:"",resumeExisting:true,privacy:"public",title:"Homura",madeForKids:false,publish:true});
  a.equal(noId.estado,"parcial");a.match(noId.motivo??"",/sin el ID/);
  const unsupported=await composeOnPage({red:"threads",profile:"",resumeExisting:true});
  a.equal(unsupported.estado,"parcial");a.match(unsupported.motivo??"",/solo está implementada para YouTube/);
});

test("Reanudar desde el editor abre Visibilidad y guarda sin pasos wizard ni nueva carga",async()=>{
  const d=doble();d.actions.openVisibility=async()=>{d.pasos.push("abrir-visibilidad");return "editor";};
  const result=await publicarYoutubeStudio(d.actions,{...opciones,file:"",resumeExisting:true});
  a.equal(result.success,true);a.ok(!d.pasos.includes("abrir"));a.ok(!d.pasos.includes("subir"));
  a.ok(!d.pasos.includes("siguiente"));a.ok(!d.pasos.includes("audiencia:false"));a.ok(d.pasos.includes("guardar"));a.ok(!d.pasos.includes("publicar"));
});

test("YouTube Studio no pulsa publicar en preparación y exige audiencia explícita",async()=>{
  const d=doble();await publicarYoutubeStudio(d.actions,{...opciones,publish:false});
  a.ok(!d.pasos.includes("publicar"));a.ok(!d.pasos.includes("confirmar"));
  await a.rejects(publicarYoutubeStudio(d.actions,{...opciones,madeForKids:undefined as unknown as boolean}),/explícitamente/);
  await a.rejects(publicarYoutubeStudio(d.actions,{...opciones,privacy:undefined as unknown as "public"}),/visibilidad/);
});

test("Los compositores sociales solo informan publicación con éxito y URL visible",async()=>{
  let data={text:"Your thread was posted",links:["https://www.threads.net/@homura/post/abc123"]};
  const page={evaluate:async()=>data} as unknown as import("puppeteer-core").Page;
  const success=await evidenciaPublicacionSocial(page,"threads",10);
  a.deepEqual(success,{success:true,id:"abc123",url:"https://www.threads.net/@homura/post/abc123"});
  data={text:"",links:[]};let now=0;
  const missing=await evidenciaPublicacionSocial(page,"threads",10,{now:()=>now,wait:async ms=>{now+=ms;}});
  a.equal(missing.success,false);a.equal(missing.url,undefined);
});
