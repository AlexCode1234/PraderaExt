import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

/** Meta descarga el video remoto: verifica que sean los mismos bytes de la copia aprobada. */
export async function verificarVideoRemoto(url:string,archivo:string,io:{request?:typeof fetch;local?:(p:string)=>AsyncIterable<Uint8Array>}={}) {
  if (!URL.canParse(url)) throw new Error("Falta una URL HTTPS válida del MP4 aprobado para que Meta pueda descargarlo.");
  const u=new URL(url);
  if(u.protocol!=="https:"||u.username||u.password)throw new Error("El video remoto necesita una URL HTTPS pública sin credenciales.");
  const hLocal=createHash("sha256");let bytes=0;
  for await(const b of (io.local??(p=>createReadStream(p)))(archivo)){hLocal.update(b);bytes+=b.byteLength;}
  const res=await(io.request??fetch)(u,{redirect:"error",signal:AbortSignal.timeout(120_000)});
  if(!res.ok||!res.body)throw new Error("No se pudo comprobar el video público. No se envió la publicación.");
  const hRemoto=createHash("sha256");let recibidos=0;
  const reader=res.body.getReader();
  try{while(true){const {done,value}=await reader.read();if(done)break;recibidos+=value.byteLength;if(recibidos>bytes)throw new Error("El video de la URL es distinto de la copia revisada. No se publicó.");hRemoto.update(value);}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(recibidos!==bytes||hRemoto.digest("hex")!==hLocal.digest("hex"))throw new Error("El video de la URL es distinto de la copia revisada. No se publicó.");
}
