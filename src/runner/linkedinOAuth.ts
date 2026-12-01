import * as http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";

import {LI_REDIRECT,LI_SCOPES,type LinkedInApp} from "./linkedinConfig";
export {LI_REDIRECT,LI_SCOPES,LI_APPS,LI_TOKEN_TOOL,type LinkedInApp,type PedidoCanalLinkedIn,pedidoCanalLinkedIn} from "./linkedinConfig";
export interface LinkedInIdentity { author: string; nombre?: string }
export interface LinkedInGrant extends LinkedInIdentity { token: string; expiresAt: number; scopes: string[] }

export function validarAppLinkedIn(c: LinkedInApp): { clientId: string; redirect: URL } {
  const clientId = String(c.clientId ?? "").trim();
  if (!/^[A-Za-z0-9_-]{4,150}$/.test(clientId)) throw new Error("Falta el Client ID de tu app de LinkedIn.");
  let u: URL; try { u = new URL(c.redirectUri || LI_REDIRECT); } catch { throw new Error("La dirección de retorno de LinkedIn no es válida."); }
  if (u.protocol !== "http:" || u.hostname !== "127.0.0.1" || !u.port || Number(u.port) < 1024 || u.username || u.password || u.search || u.hash || u.pathname !== "/pradera/linkedin/callback") {
    throw new Error(`Usa una dirección de retorno local como ${LI_REDIRECT} y regístrala exactamente en tu app.`);
  }
  return {clientId,redirect:u};
}

export function urlAutorizarLinkedIn(c: LinkedInApp, state: string): string {
  const {clientId,redirect} = validarAppLinkedIn(c), u = new URL("https://www.linkedin.com/oauth/v2/authorization");
  u.search = new URLSearchParams({response_type:"code",client_id:clientId,redirect_uri:redirect.href,state,scope:LI_SCOPES.join(" ")}).toString();
  return u.href;
}

/** Un retorno solo vale para el intento que lo inició. Nunca devuelve tokens ni mensajes del proveedor. */
export function codigoRetornoLinkedIn(url: URL, state: string): string {
  const recibidos = url.searchParams.getAll("state"), a = Buffer.from(state), b = Buffer.from(recibidos[0] ?? "");
  if (recibidos.length !== 1 || !a.length || a.length !== b.length || !timingSafeEqual(a,b)) throw new Error("Este retorno no pertenece a la conexión iniciada en Pradera.");
  if (url.searchParams.has("error")) throw new Error("LinkedIn no autorizó la conexión. Puedes volver a iniciarla cuando quieras.");
  const codes = url.searchParams.getAll("code");
  if (codes.length !== 1 || !codes[0] || codes[0].length > 4096) throw new Error("LinkedIn no devolvió un código de autorización válido.");
  return codes[0];
}

/** Lee exclusivamente la identidad del titular; no publica ni enumera contactos. */
export async function identidadLinkedIn(token: string, request: typeof fetch = fetch, signal?: AbortSignal): Promise<LinkedInIdentity> {
  const r = await request("https://api.linkedin.com/v2/userinfo", {headers:{authorization:`Bearer ${token}`},redirect:"error",signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000)});
  if (!r.ok) throw new Error(r.status === 401 ? "LinkedIn rechazó el token: reconecta la cuenta." : "No pude identificar tu perfil. Habilita «Sign In with LinkedIn using OpenID Connect» y autoriza openid y profile.");
  const j = await r.json() as {sub?: unknown; name?: unknown};
  if (typeof j.sub !== "string" || !/^[A-Za-z0-9_-]{1,150}$/.test(j.sub)) throw new Error("LinkedIn no devolvió el identificador de tu perfil.");
  return {author:`urn:li:person:${j.sub}`,...(typeof j.name === "string" ? {nombre:j.name.slice(0,120)} : {})};
}

/** Intercambia el código solo con LinkedIn; la respuesta se entrega al host, nunca al modelo o webview. */
export async function canjearLinkedIn(c: LinkedInApp, secret: string, code: string, request: typeof fetch = fetch, now = Date.now(), signal?: AbortSignal): Promise<LinkedInGrant> {
  signal?.throwIfAborted();
  const app = validarAppLinkedIn(c);
  const r = await request("https://www.linkedin.com/oauth/v2/accessToken", {method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:app.redirect.href,client_id:app.clientId,client_secret:secret}),redirect:"error",signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000)});
  if (!r.ok) throw new Error("LinkedIn no aceptó la autorización. Revisa el Client ID, la clave de la app y la dirección de retorno; luego vuelve a conectar.");
  const j = await r.json() as {access_token?: unknown; expires_in?: unknown; scope?: unknown};
  if (typeof j.access_token !== "string" || !j.access_token.trim() || !Number.isFinite(Number(j.expires_in)) || Number(j.expires_in) <= 0) throw new Error("LinkedIn devolvió una autorización incompleta.");
  const scopes = typeof j.scope === "string" ? j.scope.split(/[ ,]+/).filter(Boolean) : [...LI_SCOPES];
  if (!scopes.includes("w_member_social")) throw new Error("La autorización no permite publicar. Habilita «Share on LinkedIn» y vuelve a conectar.");
  signal?.throwIfAborted();
  const identity = await identidadLinkedIn(j.access_token,request,signal);
  signal?.throwIfAborted();
  return {...identity,token:j.access_token,expiresAt:now+Number(j.expires_in)*1000,scopes};
}

const pagina = (ok: boolean) => `<!doctype html><html lang="es"><meta charset="utf-8"><title>LinkedIn · Pradera</title><style>body{font:18px/1.6 system-ui;background:#faf8f3;color:#2b2440;max-width:36rem;margin:15vh auto;padding:2rem}h1{color:#7052ba}</style><h1>${ok ? "Autorización recibida" : "No se completó la conexión"}</h1><p>${ok ? "Vuelve a Pradera para comprobar que la cuenta quedó conectada. No se publicó nada." : "Vuelve a Pradera para revisar el estado y volver a intentarlo."}</p></html>`;
export interface ConexionLinkedIn { url: string; resultado: Promise<LinkedInGrant>; cancelar(): void }

/** Servidor solo durante el consentimiento real. Los unitarios prueban las funciones anteriores sin abrir puertos. */
export async function iniciarLinkedIn(c: LinkedInApp, secret: string, abrir: (url: string) => Promise<boolean>, request: typeof fetch = fetch): Promise<ConexionLinkedIn> {
  const {redirect} = validarAppLinkedIn(c);
  if (!secret.trim()) throw new Error("Falta la clave de la app de LinkedIn: guárdala con «Clave de la app».");
  const state = randomBytes(32).toString("hex"), url = urlAutorizarLinkedIn(c,state);
  const abort=new AbortController();
  let consumed = false, finish!: (g: LinkedInGrant) => void, fail!: (e: Error) => void, timer: ReturnType<typeof setTimeout> | undefined;
  const resultado = new Promise<LinkedInGrant>((resolve,reject)=>{finish=resolve;fail=reject;});
  void resultado.catch(()=>undefined);
  const close = () => { clearTimeout(timer); srv.close(); };
  const cancelar = () => {abort.abort();consumed=true;close();fail(new Error("Conexión de LinkedIn cancelada."));};
  const srv = http.createServer(async(req,res)=>{
    res.setHeader("Cache-Control","no-store");res.setHeader("Referrer-Policy","no-referrer");res.setHeader("Connection","close");
    res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    if(req.method!=="GET"||req.headers.host!==redirect.host||req.headers.origin||!req.url?.startsWith("/")||req.url.startsWith("//")||req.url.length>10_000){res.writeHead(400);res.end();return;}
    const u = new URL(req.url || "/",redirect);
    if(u.pathname!==redirect.pathname){res.writeHead(404);res.end();return;}
    if(consumed){res.writeHead(410);res.end();return;}
    let code: string;
    try {code=codigoRetornoLinkedIn(u,state);} catch(e){res.writeHead(400,{"Content-Type":"text/html; charset=utf-8"});res.end(pagina(false));if(u.searchParams.get("state")===state && u.searchParams.has("error")){consumed=true;close();fail(e as Error);}return;}
    consumed=true;
    try {const grant=await canjearLinkedIn(c,secret,code,request,Date.now(),abort.signal);abort.signal.throwIfAborted();res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(pagina(true));finish(grant);}
    catch{res.writeHead(400,{"Content-Type":"text/html; charset=utf-8"});res.end(pagina(false));fail(new Error("No se completó la conexión de LinkedIn. Revisa los productos, las credenciales y la dirección de retorno de la app."));}
    finally{close();}
  });
  try {
    await new Promise<void>((resolve,reject)=>{srv.once("error",reject);srv.listen(Number(redirect.port),"127.0.0.1",()=>{srv.removeListener("error",reject);resolve();});});
    srv.on("error",()=>{close();fail(new Error("Se interrumpió el retorno de LinkedIn."));});
    timer=setTimeout(()=>{abort.abort();consumed=true;close();fail(new Error("La conexión de LinkedIn venció. Puedes volver a iniciarla."));},5*60_000);
    if(!(await abrir(url))){cancelar();throw new Error("No pude abrir el navegador para conectar LinkedIn.");}
    return {url,resultado,cancelar};
  } catch(e){close();throw new Error((e as NodeJS.ErrnoException).code==="EADDRINUSE" ? "El puerto de retorno de LinkedIn está ocupado. Cierra el otro intento o elige otro puerto y regístralo en la app." : "No pude iniciar la conexión de LinkedIn. Revisa la configuración local.");}
}
