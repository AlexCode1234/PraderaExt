import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runConn } from "../src/runner/connectors";
import type { ConnStep } from "../src/types";
import type { ResolvedAccount } from "../src/runner/accounts";
import { esDestinoSocialAPI } from "../src/redesSociales";

test("entrega el MP4 aprobado a Meta por S3 privado y continúa el mismo contenedor", async t => {
  const dir = await mkdtemp(join(tmpdir(),"pradera-medios-"));
  const archivo = join(dir,"clip.mp4"), bytes = Buffer.from("MP4 de prueba");
  await writeFile(archivo, bytes);
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const api = {id:"social",name:"Marca",service:"threads",fields:{userId:"123"}};
  const bucket = {id:"almacen",name:"Medios",service:"s3",fields:{endpoint:"https://bucket.example",bucket:"medios",accessKey:"key",region:"auto"}};
  const env = {accounts:{resolve:async (id:string|undefined)=> {
    assert.ok(id==="social" || id==="almacen");
    return (id==="almacen"?{account:bucket,secrets:{secret:"secret"}}:{account:api,secrets:{token:"token"}}) as ResolvedAccount;
  }},expand:(s:string)=>s,log:()=>{}};
  let subidas=0, creaciones=0, consultas=0, distinto=false;
  const ok=(body:unknown)=>Response.json(body);
  t.mock.method(globalThis,"fetch",async (input:RequestInfo | URL, init?:RequestInit)=>{
    const url = new URL(String(input));
    if(url.host==="bucket.example"){
      if(init?.method==="PUT"){subidas++;assert.deepEqual(Buffer.from(init.body as Uint8Array),bytes);return new Response(null);}
      assert.ok(url.searchParams.has("X-Amz-Signature"));return new Response(distinto?"distinto":bytes);
    }
    assert.equal(url.host,"graph.threads.net");
    if(url.pathname.endsWith("/123/threads")){creaciones++;assert.match(String(init?.body),/video_url=/);return ok({id:"987"});}
    if(url.pathname.endsWith("/987")){consultas++;return ok({id:"987",status:"PUBLISHED"});}
    throw Error("Petición inesperada");
  });
  const paso:ConnStep={kind:"conn",id:"pub",title:"Threads",op:"threads.publicar",account:"social",s3:"almacen",video:archivo,texto:"Clip"};
  assert.equal((await runConn(paso,env) as {publicado:boolean}).publicado,true);
  assert.equal((await runConn({...paso,publicacion:"987",s3:""},env) as {publicado:boolean}).publicado,true);
  assert.deepEqual([subidas,creaciones,consultas],[1,1,2]);
  distinto=true;
  await assert.rejects(runConn(paso,env),/distinto/);
  assert.equal(creaciones,1);
  await assert.rejects(runConn({...paso,s3:""},env),/S3\/R2/);
});

test("reconoce los compositores antiguos de las cinco redes",()=>{
  for(const host of ["www.instagram.com","threads.net","www.linkedin.com","www.tiktok.com","studio.youtube.com"])assert.equal(esDestinoSocialAPI("", "https://"+host),true);
  assert.equal(esDestinoSocialAPI("", "https://otro.example"),false);
});
