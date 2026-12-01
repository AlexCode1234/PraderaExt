import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { validarLectura, type LecturaPersonal } from "./lecturaPersonal";

const portal = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Compartir pestaña · Pradera</title><style>body{font:17px/1.5 system-ui;max-width:42rem;margin:8vh auto;padding:1rem;color:#242139;background:#faf8f3}a,button{color:#51328f}button{padding:.5rem 1rem}textarea{display:block;width:95%;margin:.5rem 0}code{overflow-wrap:anywhere}summary{cursor:pointer;margin:1rem 0}#estado{font-weight:600}</style><main><h1>Compartir una página con Pradera</h1><p id="encargo"></p><p><a id="destino" target="_blank" rel="noopener noreferrer">Abrir la página solicitada</a></p><p>Si ya la tienes abierta, usa esa pestaña. Completa allí cualquier verificación. Pulsa el complemento <b>Pradera · compartir pestaña</b> y elige el bot que recibirá la lectura.</p><details><summary>Instalar el complemento en Chrome o Edge</summary><p>En la página de extensiones de tu navegador, activa el modo de desarrollador, pulsa <b>Cargar descomprimida</b> y selecciona esta carpeta de Pradera.</p><code id="carpeta"></code></details><details><summary>Compartir texto seleccionado manualmente</summary><p>Copia el texto que quieres entregar de la página solicitada y pégalo aquí. Esta opción entrega solo el texto que selecciones.</p><textarea id="texto" rows="5" maxlength="50000"></textarea><button id="enviar" disabled>Entregar texto al bot</button></details><p id="estado" role="status">Conectando con Pradera…</p></main><script src="/pradera/lector.js"></script></html>`;
const script = `(async () => {
 const token=location.hash.slice(1), auth={Authorization:"Bearer "+token}, el=id=>document.getElementById(id);
 const estado=el("estado");
 try {
  const res=await fetch("/pradera/pedido",{headers:auth,credentials:"omit"});
  if(!res.ok) throw Error("Este pedido venció. Vuelve a abrirlo desde Pradera.");
  const {url,bot,carpeta}=await res.json();
  for(const [name,content] of [["pradera-url",url],["pradera-bot",bot]]){const m=document.createElement("meta");m.name=name;m.content=content;document.head.append(m);}
  el("destino").href=url; el("encargo").textContent=bot+" solicita una lectura de "+new URL(url).hostname+"."; el("carpeta").textContent=carpeta;
  estado.textContent="Esperando la lectura de la página."; el("enviar").disabled=false;
  el("enviar").onclick=async()=>{try{
   const v=el("texto").value.trim(); if(!v) return;
   const p=document.createElement("p");p.textContent=v;
   const r=await fetch("/pradera/lectura",{method:"POST",credentials:"omit",headers:{...auth,"Content-Type":"application/json"},body:JSON.stringify({url,titulo:"Selección manual",html:p.outerHTML})});
   if(!r.ok) throw Error("No se pudo entregar la selección. Revisa el pedido en Pradera.");
   el("texto").value="";el("enviar").disabled=true;estado.textContent="Lectura entregada. Puedes cerrar esta pestaña.";
  }catch(e){estado.textContent=e.message;}};
 }catch(e){estado.textContent=e.message;}
})()`;

/** Una sola entrega explícita. El token viaja en el fragmento local y nunca llega al sitio consultado. */
export async function recibirPestana(o: {url:string; bot:string; carpeta:string; abrir:(url:string)=>PromiseLike<boolean>; signal:AbortSignal; firmar?:(p:Record<string,unknown>)=>{contenido:string;firma:string}}): Promise<LecturaPersonal> {
  if(o.signal.aborted) throw new Error("Lectura cancelada.");
  const token=randomBytes(32).toString("hex");
  const vence=Date.now()+15*60_000;
  let origen="";
  let entregada=false;
  let done!: (v:LecturaPersonal)=>void, fail!: (e:Error)=>void;
  const resultado=new Promise<LecturaPersonal>((res,rej)=>{done=res;fail=rej});
  const server=createServer(async(req,res)=>{
    const responder=(code:number, tipo:string, data:string)=>{
      res.writeHead(code,{"Content-Type":tipo+"; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});res.end(data);
    };
    if (!origen || "http://"+req.headers.host!==origen) return responder(403,"text/plain","Origen incorrecto.");
    if(req.method==="GET" && req.url==="/pradera/lectura") return responder(200,"text/html",portal);
    if(req.method==="GET" && req.url==="/pradera/lector.js") return responder(200,"text/javascript",script);
    if(req.headers.authorization!=="Bearer "+token) return responder(403,"text/plain","Pedido vencido.");
    if(req.method==="GET" && req.url==="/pradera/pedido") return responder(200,"application/json",JSON.stringify({url:o.url,bot:o.bot,carpeta:o.carpeta, prueba:o.firmar?.({url:o.url,origen,vence,nonce:createHash("sha256").update(token).digest("hex")})}));
    if(req.method!=="POST" || req.url!=="/pradera/lectura" || req.headers.origin!==origen || !req.headers["content-type"]?.startsWith("application/json")) return responder(403,"text/plain","Solicitud incorrecta.");
    try {
      let size=0; const chunks:Buffer[]=[];
      for await (const chunk of req) {size+=chunk.length;if(size>1_500_000) return responder(413,"text/plain","La selección supera el límite.");chunks.push(chunk);}
      const d=validarLectura(JSON.parse(Buffer.concat(chunks).toString("utf8")),o.url);
      if (entregada || o.signal.aborted) return responder(409,"text/plain","Esta solicitud ya terminó.");
      entregada=true;
      responder(200,"text/plain","Lectura entregada."); done(d);
    } catch {responder(400,"text/plain","La lectura no coincide con el pedido o requiere verificación.");}
  });
  const abort=()=>fail(new Error("Se cerró la solicitud de lectura. Puedes volver a abrirla desde Pradera."));
  try {
    await new Promise<void>((res,rej)=>{server.once("error",rej);server.listen(0,"127.0.0.1",res);});
    const addr=server.address();if(!addr || typeof addr==="string") throw new Error("El portal de lectura no está disponible.");
    origen="http://127.0.0.1:"+addr.port;
    o.signal.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,15*60_000);
    try {
      if(o.signal.aborted) abort();
      else void Promise.resolve(o.abrir(origen+"/pradera/lectura#"+token)).then(ok=>{if(!ok) fail(new Error("Tu navegador no abrió la solicitud."));},e=>fail(e));
      return await resultado;
    } finally {clearTimeout(timer);}
  } finally {o.signal.removeEventListener("abort",abort);server.close();server.closeIdleConnections();}
}
