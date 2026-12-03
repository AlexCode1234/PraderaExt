import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

const API = "https://www.googleapis.com/youtube/v3/";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
type Cliente = { client_id: string; client_secret: string };
type Conexion = { client: string; refreshToken?: string };
type Pagina<T> = { items?: T[]; nextPageToken?: string };
type Canal = { id: string; snippet: { title: string }; contentDetails: { relatedPlaylists: { uploads: string } } };
type Video = { id: string; snippet: { title: string; publishedAt: string; channelId?: string }; status?: { privacyStatus?: string }; processingDetails?: { processingStatus?: string }; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } };
type Comentario = { id: string; snippet: { textDisplay: string; publishedAt: string; likeCount: number } };
type Hilo = { snippet: { topLevelComment: Comentario; totalReplyCount: number } };
import { tituloYoutube } from "../publicaciones";
const identificador = (v: unknown) => String(v ?? "").trim();
const limite = (v: unknown) => Math.max(1, Math.min(100, Math.floor(Number(v) || 25)));

export function clienteYoutube(json: string): Cliente {
  let parsed: unknown;
  try { parsed = JSON.parse(json.replace(/^\uFEFF/, "")); } catch { /* formato inválido */ }
  const cliente = (parsed as { installed?: Partial<Cliente> } | undefined)?.installed;
  if (typeof cliente?.client_id!=="string" || !cliente.client_id.endsWith(".apps.googleusercontent.com") || typeof cliente.client_secret!=="string" || !cliente.client_secret) {
    throw new Error("Elige el JSON de un cliente OAuth de tipo Aplicación de escritorio de Google Cloud.");
  }
  return { client_id: cliente.client_id, client_secret: cliente.client_secret };
}

async function canjear(c: Cliente, campos: Record<string,string>, request: typeof fetch) {
  const res = await request(URL_TOKEN, {
    method:"POST", body:new URLSearchParams({...c,...campos}), redirect:"error", signal:AbortSignal.timeout(20_000),
  });
  const j = await res.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; error?: string };
  if (!res.ok || !j.access_token) throw new Error(j.error==="invalid_grant" ? "La autorización de YouTube venció o se revocó. Vuelve a conectar la cuenta." : `Google no pudo autorizar YouTube (HTTP ${res.status}). Revisa el cliente OAuth y los permisos de la app.`);
  return { token:j.access_token, refresh:j.refresh_token };
}

/** Autoriza al dueño en su navegador. El callback está limitado al equipo, con estado y PKCE. */
export async function autorizarYoutube(json: string, abrir: (url: string) => PromiseLike<boolean>, request: typeof fetch = fetch) {
  const cliente = clienteYoutube(json);
  const estado = randomBytes(32).toString("base64url"), verificador = randomBytes(48).toString("base64url");
  let entregar!: (codigo: string) => void;
  let rechazar!: (error: Error) => void;
  const respuesta = new Promise<string>((ok, fail) => { entregar=ok;rechazar=fail; });
  void respuesta.catch(() => undefined);
  const srv = createServer((req,res) => {
    const url = new URL(req.url?.startsWith("/") ? req.url : "/", "http://127.0.0.1");
    const recibido = Buffer.from(url.searchParams.get("state") ?? ""), esperado = Buffer.from(estado);
    if (req.method!=="GET" || url.pathname!=="/oauth/youtube" || recibido.length!==esperado.length || !timingSafeEqual(recibido,esperado)) {
      res.writeHead(400).end("Solicitud inválida."); return;
    }
    const code=url.searchParams.get("code");
    res.writeHead(200,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"});
    res.end(code ? "Autorización recibida. Vuelve a Pradera para verificar tu canal." : "Autorización cancelada. Puedes volver a Pradera.");
    if(code)entregar(code);else rechazar(new Error("Cancelaste la autorización de YouTube."));
  });
  const timer = setTimeout(() => rechazar(new Error("No llegó la autorización de YouTube a tiempo. Vuelve a conectar.")), 180_000);
  try {
    await new Promise<void>((ok,fail)=>{srv.once("error",fail);srv.listen(0,"127.0.0.1",ok);});
    const redirect_uri=`http://127.0.0.1:${(srv.address() as AddressInfo).port}/oauth/youtube`;
    const query=new URLSearchParams({
      client_id:cliente.client_id,redirect_uri,response_type:"code",scope:SCOPE,state:estado,access_type:"offline",prompt:"consent select_account",
      code_challenge:createHash("sha256").update(verificador).digest("base64url"),code_challenge_method:"S256",
    });
    if (!await abrir(`https://accounts.google.com/o/oauth2/v2/auth?${query}`)) throw new Error("No pude abrir Google para autorizar YouTube.");
    const auth=await canjear(cliente,{grant_type:"authorization_code",code:await respuesta,redirect_uri,code_verifier:verificador},request);
    if(!auth.refresh)throw new Error("Google no entregó autorización para futuras ejecuciones. Vuelve a conectar.");
    const canal=await canalPropio(auth.token,request);
    return {refreshToken:auth.refresh,id:canal.id,nombre:canal.snippet.title};
  } finally { clearTimeout(timer);srv.close();srv.closeAllConnections(); }
}

async function datos<T>(token: string, recurso: string, params: Record<string,string>, request: typeof fetch, body?: object, method?: string): Promise<T> {
  const r=await request(`${API}${recurso}?${new URLSearchParams(params)}`,{
    headers:{Authorization:`Bearer ${token}`,...(body?{"content-type":"application/json"}:{})},
    ...(body?{method:method??"POST",body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(30_000),
  });
  const j=await r.json().catch(()=>null);
  if (!r.ok || !j) {
    const razon=j?.error?.errors?.[0]?.reason;
    const seguro=typeof razon==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,50}$/.test(razon)?` · ${razon}`:"";
    throw new Error(`YouTube respondió HTTP ${r.status}${seguro}. Revisa el permiso o el recurso de la tarjeta.`);
  }
  return j as T;
}

async function canalPropio(token:string,request:typeof fetch,esperado?:string):Promise<Canal> {
  const r=await datos<Pagina<Canal>>(token,"channels",{part:"id,snippet,contentDetails",mine:"true"},request);
  const canal=r.items?.length===1?r.items[0]:undefined;
  if (!canal?.id || !canal.contentDetails?.relatedPlaylists?.uploads) throw new Error("No pude identificar un único canal de YouTube. Autoriza la cuenta del canal correcto.");
  if (esperado && canal.id!==esperado) throw new Error("La autorización pertenece a otro canal. Vuelve a conectar la cuenta de YouTube en Pradera.");
  return canal;
}

export function idVideoYoutube(value: unknown): string {
  const raw=identificador(value);
  if (/^[\w-]{11}$/.test(raw)) return raw;
  try {
    const u=new URL(raw);
    const id=u.hostname==="youtu.be"?u.pathname.slice(1):["www.youtube.com","youtube.com","m.youtube.com"].includes(u.hostname)?u.searchParams.get("v")??/^\/(?:shorts|live)\/([\w-]+)\/?$/.exec(u.pathname)?.[1]:"";
    return /^[\w-]{11}$/.test(id??"")?id!:"";
  } catch { return ""; }
}
const medida = (v?: string) => v && /^\d+$/.test(v) ? Number(v) : null;
export type YoutubeClock = { now?: () => number; wait?: (ms:number) => Promise<void>; maxAttempts?: number; pollIntervalMs?: number; maxWaitMs?: number; shouldStop?: () => boolean };
const dormir=(ms:number)=>new Promise<void>(ok=>setTimeout(ok,ms));
type ResultadoVideo = {id:string;url:string;estado:"processing"|"processed"|"failed"|"unknown";privacidad:"private"|"unlisted"|"public"|null;publicado:boolean;motivo?:string;continuacion?:string};
function resultadoVideo(v:Video|undefined):ResultadoVideo {
  const estado=v?.processingDetails?.processingStatus;
  const privacidad=v?.status?.privacyStatus;
  const validPrivacy=privacidad==="private"||privacidad==="unlisted"||privacidad==="public"?privacidad:null;
  const procesado=estado==="succeeded";
  const publicado=procesado&&validPrivacy==="public";
  return {id:v?.id??"",url:v?.id?`https://www.youtube.com/watch?v=${v.id}`:"",estado:estado==="succeeded"?"processed":estado==="failed"?"failed":estado?"processing":"unknown",privacidad:validPrivacy,publicado,...(!procesado?{motivo:estado==="failed"?"YouTube no pudo procesar el video.":"YouTube aún procesa el video.",continuacion:"Vuelve a consultar youtube.estado antes de publicarlo."}:validPrivacy!=="public"?{motivo:`La visibilidad verificada es ${validPrivacy??"desconocida"}.`,continuacion:"Elige publicar de nuevo cuando la visibilidad deseada esté confirmada."}:{})};
}
async function leerEstado(token:string,id:string,canalId:string,request:typeof fetch):Promise<Video|undefined>{
  const r=await datos<Pagina<Video>>(token,"videos",{part:"id,snippet,status,processingDetails",id},request);
  const v=r.items?.find(x=>x.id===id);
  if(v && v.snippet?.channelId!==canalId)throw new Error("El video no pertenece al canal de YouTube autorizado.");
  return v;
}
async function esperarEstado(token:string,id:string,canalId:string,request:typeof fetch,clock:YoutubeClock={}):Promise<Video|undefined>{
  const max=Math.max(1,Math.min(60,Math.floor(clock.maxAttempts??3))), wait=clock.wait??dormir, now=clock.now??Date.now, shouldStop=clock.shouldStop??(()=>false), delay=Math.max(0,clock.pollIntervalMs??1000), deadline=now()+Math.max(0,clock.maxWaitMs??3000);
  let video:Video|undefined;
  for(let i=0;i<max;i++){
    if(shouldStop())return video;
    video=await leerEstado(token,id,canalId,request);
    const status=video?.processingDetails?.processingStatus;
    if(!video||status==="succeeded"||status==="failed"||shouldStop())return video;
    if(i<max-1&&now()<deadline)await wait(Math.min(delay,Math.max(0,deadline-now())));
    else break;
  }
  return video;
}

export async function youtubeApi(op: string, cuenta: Conexion, canalEsperado: string, p: Record<string,unknown>, expand: (ruta:string)=>string, request: typeof fetch=fetch, clock:YoutubeClock={}): Promise<unknown>{
  if(!cuenta.refreshToken || !canalEsperado)throw new Error("Autoriza este canal con «Conectar YouTube» en Tools y MCP → Cuentas.");
  const {token}=await canjear(clienteYoutube(cuenta.client),{grant_type:"refresh_token",refresh_token:cuenta.refreshToken},request);
  const canal=await canalPropio(token,request,canalEsperado);
  if(op==="youtube.canal")return {id:canal.id,nombre:canal.snippet.title};
  if(op==="youtube.videos"){
    const r=await datos<Pagina<{contentDetails:{videoId:string}}>>(token,"playlistItems",{part:"contentDetails",playlistId:canal.contentDetails.relatedPlaylists.uploads,maxResults:String(Math.min(50,limite(p.limit)))},request);
    const ids=(r.items??[]).map(i=>i.contentDetails.videoId);
    if(!ids.length)return [];
    const videos=await datos<Pagina<Video>>(token,"videos",{part:"snippet,statistics",id:ids.join(",")},request);
    const porId=new Map((videos.items??[]).map(v=>[v.id,v]));
    return ids.flatMap(id=>{
      const v=porId.get(id);
      return v?[{id:v.id,titulo:v.snippet.title,publicado:v.snippet.publishedAt,url:`https://www.youtube.com/watch?v=${v.id}`,vistas:medida(v.statistics?.viewCount),meGusta:medida(v.statistics?.likeCount),comentarios:medida(v.statistics?.commentCount)}]:[];
    });
  }
  if(op==="youtube.comentarios"){
    const video=idVideoYoutube(p.video);
    if(!video)throw new Error("Indica un video de YouTube por ID, enlace o Shorts.");
    const r=await datos<Pagina<Hilo>>(token,"commentThreads",{part:"snippet",videoId:video,order:"time",textFormat:"plainText",maxResults:String(limite(p.limit)),...(p.cursor?{pageToken:identificador(p.cursor)}:{})},request);
    return {filas:(r.items??[]).map(({snippet:s})=>({id:s.topLevelComment.id,video,texto:s.topLevelComment.snippet.textDisplay,publicado:s.topLevelComment.snippet.publishedAt,meGusta:s.topLevelComment.snippet.likeCount,respuestas:s.totalReplyCount})),siguiente:r.nextPageToken??null};
  }
  if(op==="youtube.responder_comentario"){
    const parentId=identificador(p.comentario),texto=identificador(p.texto);
    if(!/^[\w.-]{5,200}$/.test(parentId)||!texto)throw new Error("Indica el ID del comentario y la respuesta.");
    const r=await datos<Comentario>(token,"comments",{part:"snippet"},request,{snippet:{parentId,textOriginal:texto}});
    if(!r.id)throw new Error("YouTube no devolvió el ID de la respuesta. Comprueba el comentario antes de intentar de nuevo.");
    return {id:r.id,comentario:parentId};
  }
  if(op==="youtube.estado"||op==="youtube.publicar_existente"){
    const id=idVideoYoutube(p.video??p.id);
    if(!id)throw new Error("Indica un video de YouTube por ID o URL.");
    let video=await leerEstado(token,id,canal.id,request);
    if(!video)throw new Error("YouTube no encontró el video en el canal autorizado.");
    if(op==="youtube.publicar_existente"){
      const privacidad=identificador(p.privacidad)||"private";
      if(!["private","unlisted","public"].includes(privacidad))throw new Error("Elige una visibilidad válida para el video.");
      if(video.processingDetails?.processingStatus==="processing")video=await esperarEstado(token,id,canal.id,request,clock)??video;
      if(clock.shouldStop?.())return {...resultadoVideo(video),publicado:false,motivo:"Se canceló antes de cambiar la visibilidad; se conserva el video existente.",continuacion:"Reanuda youtube.publicar_existente cuando el procesamiento esté listo."};
      if(video.processingDetails?.processingStatus!=="succeeded")return resultadoVideo(video);
      try { await datos<Video>(token,"videos",{part:"status"},request,{id,status:{privacyStatus:privacidad}},"PUT"); }
      catch {
        let actual:Video|undefined;
        try { actual=await leerEstado(token,id,canal.id,request); } catch { /* conserva el video previamente verificado */ }
        const result=resultadoVideo(actual??video);
        return {...result,publicado:false,motivo:"YouTube rechazó el cambio de visibilidad; el video conserva su estado verificado.",continuacion:"Revisa YouTube Studio y vuelve a consultar youtube.estado."};
      }
    }
    const verificado=op==="youtube.publicar_existente"?await leerEstado(token,id,canal.id,request):video;
    return resultadoVideo(verificado);
  }
  if(op==="youtube.publicar")return subirYoutube(token,canal.id,p,expand,request,clock);
  throw new Error("Acción de YouTube desconocida.");
}

async function subirYoutube(token:string,canalId:string,p:Record<string,unknown>,expand:(ruta:string)=>string,request:typeof fetch,clock:YoutubeClock){
  const titulo=tituloYoutube(identificador(p.titulo),identificador(p.tituloCorto)), privacidad=identificador(p.privacidad)||"private", ruta=identificador(p.video);
  // cada falta se dice por separado (antes salían las tres juntas y no se sabía cuál era)
  if (!titulo) throw new Error("YouTube necesita un título: la pieza no trae ninguno.");
  if (!ruta || !/\.mp4$/i.test(ruta)) throw new Error(`YouTube necesita un MP4 local: ${ruta ? `«${ruta.split(/[\/]/).pop()}» no es un .mp4` : "la pieza no trae video"}.`);
  if (!["private","unlisted","public"].includes(privacidad)) throw new Error(`YouTube necesita una visibilidad válida (private, unlisted o public); llegó «${privacidad.slice(0,20)}».`);
  const video=expand(ruta), archivo=await stat(video);
  if(!archivo.isFile()||!archivo.size)throw new Error("El video de YouTube está vacío.");
  const headers={Authorization:`Bearer ${token}`};
  const init=await request("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",{
    method:"POST", headers:{...headers,"content-type":"application/json","x-upload-content-type":"video/mp4","x-upload-content-length":String(archivo.size)},
    body:JSON.stringify({snippet:{title:titulo,description:identificador(p.texto),categoryId:"28"},status:{privacyStatus:privacidad,...(typeof p.paraNinos==="boolean"?{selfDeclaredMadeForKids:p.paraNinos}:{})}}),
    redirect:"error",signal:AbortSignal.timeout(30_000),
  });
  if(!init.ok||!init.headers.get("location"))throw new Error(`YouTube no inició la subida (HTTP ${init.status}).`);
  const url=new URL(init.headers.get("location")!);
  if(url.protocol!=="https:"||url.hostname!=="www.googleapis.com"||url.username||url.password||!url.pathname.startsWith("/upload/youtube/v3/"))throw new Error("YouTube devolvió una dirección de subida inesperada.");
  const flujo=createReadStream(video);
  try {
    const req:RequestInit&{duplex:"half"}={method:"PUT",headers:{...headers,"content-type":"video/mp4","content-length":String(archivo.size)},body:Readable.toWeb(flujo) as ReadableStream,duplex:"half",redirect:"error",signal:AbortSignal.timeout(15*60_000)};
    const res=await request(url,req);
    const r=await res.json().catch(()=>null) as {id?:string;status?:{privacyStatus?:string}}|null;
    if(!res.ok||!r?.id)throw new Error(`No pude confirmar la subida a YouTube (HTTP ${res.status}). Comprueba YouTube Studio antes de repetir.`);
    try {
      const actual=await esperarEstado(token,r.id,canalId,request,clock);
      return resultadoVideo(actual??{id:r.id,snippet:{title:"",publishedAt:""},status:r.status});
    } catch {
      return {...resultadoVideo({id:r.id,snippet:{title:"",publishedAt:""}}),motivo:"La subida entregó un ID, pero no pude verificar procesamiento y privacidad.",continuacion:"Consulta youtube.estado antes de repetir o publicar el video."};
    }
  } finally { flujo.destroy(); }
}
