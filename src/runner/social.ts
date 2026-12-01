import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { findBrowser, closeBrowser } from "./video";
import { looksBlocked } from "./office";
import { esVerificacionVisible } from "./verificacionVisible";
import { URL_COMPOSITOR } from "../redesSociales";

type Page = import("puppeteer-core").Page;
type Handle = import("puppeteer-core").ElementHandle<Element>;

/**
 * PREPARAR UNA PUBLICACIÓN POR LA WEB — abre la página de «crear publicación» de una red en un perfil de navegador donde la persona YA inició
 * sesión, sube el archivo y escribe el texto. Por defecto se detiene ahí: el botón «Publicar» lo pulsa la persona.
 * El navegador se maneja con puppeteer-core sobre el Chrome o Edge instalado (el mismo de los videos y del lector web): no hay otra herramienta que sumar.
 *
 * Reglas (todas probadas contra una página local de mentira, nunca contra una red real):
 *  - Nunca escribe usuarios ni contraseñas, ni toca un campo de contraseña. Si la página pide iniciar sesión, se detiene y lo dice
 *    (con la ventana visible queda abierta para que la persona inicie sesión sola; el perfil recuerda la sesión para el siguiente intento).
 *  - No salta CAPTCHAs ni verificaciones: si aparece uno, se detiene.
 *  - Solo pulsa «Publicar» si la tarjeta lo pide (`publicar: "si"`) Y el flujo ya pasó por una aprobación humana (lo exige el motor).
 *  - Con un preajuste (`red: "linkedin"`) la dirección y los selectores ya vienen puestos, con varias alternativas en orden (por rol, texto visible
 *    o aria-label; no por clases generadas). `selectorTexto` / `selectorArchivo` / `selectorPublicar` los sobreescriben.
 *    Los sitios cambian su página y Pradera no promete que sirvan para siempre: si un paso falla, deja una captura y dice cuál.
 */
export interface ComposeOpts {
  url?: string; profile: string; file?: string; text?: string; red?: string;
  selText?: string; selFile?: string; selPublish?: string;
  publish?: boolean; visible?: boolean; browser?: string; timeoutMs?: number; log?: (l: string) => void;
  /** Tope para abrir el navegador y la página (ms); por defecto el mismo `timeoutMs`. Las pruebas lo suben para no fallar por una máquina cargada sin alargar las esperas de elementos que faltan. */
  navMs?: number;
  /** Carpeta donde dejar la captura si un paso falla (por defecto, dentro del perfil). */
  shotsDir?: string;
  /** Tope de espera a que termine de subir el archivo (ms). */
  uploadMs?: number;
  /**
   * Cuánto esperar (ms) a que la PERSONA inicie sesión o resuelva una verificación (CAPTCHA) en la ventana abierta. 0 = no esperar: se detiene como antes.
   * Pradera nunca toca la verificación: avisa (`alPedirPersona`), mira cada 2 s si desapareció y sigue sola. Solo con ventana visible (salvo `esperarOculto`).
   */
  esperarPersonaMs?: number;
  /** Solo pruebas: esperar también con la ventana oculta (la página de mentira se «resuelve» sola). */
  esperarOculto?: boolean;
  /** YouTube Studio: título del video. */
  title?: string;
  /** YouTube Studio: privacidad elegida explícitamente por la persona/flujo. */
  privacy?: "private" | "unlisted" | "public";
  /** YouTube Studio: respuesta explícita a la audiencia infantil requerida por YouTube. */
  madeForKids?: boolean;
  /** Página ya abierta e iniciada en sesión; no se copian cookies ni tokens. */
  page?: Page;
  /** Reabrir el editor de un video previamente subido, sin seleccionar ni enviar archivo. */
  resumeExisting?: boolean;
  existingVideoId?: string;
  /** Se llama UNA vez por espera, al detectar que hace falta la persona (avisar por el IDE, WhatsApp o correo). Si falla, la espera sigue. */
  alPedirPersona?: (a: AvisoPersona) => void | Promise<void>;
}
export interface AvisoPersona { motivo: "sesion" | "verificacion"; red: string; host: string; perfil: string; minutos: number }
export interface ComposeResult { estado: "listo" | "publicado" | "parcial"; url: string; archivo: string; texto: string; perfil: string; nota: string; id?: string; urlVideo?: string; privacidad?:StudioPrivacy; motivo?:string; pasos?: string[]; /** Veces que se esperó a la persona (sesión o verificación) y ella lo resolvió. */ esperas?: number }

/** Selectores de puppeteer, en orden de preferencia: `::-p-aria(nombre)` y `::-p-text(texto)` buscan por lo que la persona ve; CSS solo con atributos estables. */
interface Preajuste {
  nombre: string; url: string;
  /** Direcciones que significan «no hay sesión». */
  sesion: RegExp;
  abrir: string[]; texto: string[]; medio: string[]; archivo: string[]; progreso: string[]; siguiente: string[]; publicar: string[];
  /** El cuadro de texto recién aparece tras subir el archivo (Instagram, TikTok): exige archivo y no espera el texto al abrir. */
  textoTrasArchivo?: boolean;
  /** Cuántas pantallas «Siguiente» hay entre la subida y el texto (Instagram: recorte y filtros = 2). Sin definir: pulsa uno si aparece (LinkedIn). */
  siguienteVeces?: number;
  /** El cuadro viene con texto puesto (TikTok pone el nombre del archivo): se vacía antes de escribir. */
  limpiarTexto?: boolean;
  studio?: boolean;
}
const aria = (...n: string[]) => n.map(x => `::-p-aria(${x})`);
export const REDES: Record<string, Preajuste> = {
  linkedin: {
    nombre: "LinkedIn", url: URL_COMPOSITOR.linkedin,
    sesion: /linkedin\.com\/(login|authwall|uas\/|checkpoint|signup)/i,
    abrir: [...aria("Start a post", "Empezar una publicación", "Crear una publicación", "Comienza una publicación"), "::-p-text(Start a post)", "::-p-text(Empezar una publicación)", "::-p-text(Crear una publicación)"],
    texto: ['[role="dialog"] [contenteditable="true"][role="textbox"]', '[role="dialog"] [contenteditable="true"]', '[contenteditable="true"][role="textbox"]', "div.ql-editor[contenteditable='true']", ...aria("Text editor for creating content", "Editor de texto para crear contenido")],
    medio: [...aria("Add media", "Add a video", "Agregar contenido multimedia", "Añadir contenido multimedia", "Agregar un video", "Añadir un vídeo", "Add a photo"), 'button[aria-label*="media" i]', 'button[aria-label*="multimedia" i]'],
    archivo: ['input[type="file"]'],
    progreso: ['[role="progressbar"]', "progress", '[aria-busy="true"]'],
    siguiente: aria("Next", "Siguiente", "Done", "Listo"),
    publicar: [...aria("Post", "Publicar"), 'button[aria-label="Post" i]', 'button[aria-label="Publicar" i]'],
  },
  facebook: {
    nombre: "Facebook", url: URL_COMPOSITOR.facebook,
    sesion: /facebook\.com\/(login|checkpoint|recover|two_step_verification|r\.php)/i,
    abrir: [...aria("Create a post", "Crear publicación", "Crear una publicación"), "::-p-text(What's on your mind)", "::-p-text(¿Qué estás pensando)"],
    texto: ['[role="dialog"] [contenteditable="true"][role="textbox"]', '[role="dialog"] [contenteditable="true"]'],
    medio: [...aria("Photo/video", "Foto/video", "Foto/vídeo"), "::-p-text(Photo/video)", "::-p-text(Foto/video)"],
    archivo: ['[role="dialog"] input[type="file"]', 'input[type="file"][accept*="video"]', 'input[type="file"]'],
    progreso: ['[role="dialog"] [role="progressbar"]', '[role="progressbar"]', '[aria-busy="true"]'],
    siguiente: aria("Next", "Siguiente"),
    publicar: [...aria("Post", "Publicar"), '[role="dialog"] [aria-label="Post" i][role="button"]', '[role="dialog"] [aria-label="Publicar" i][role="button"]'],
  },
  instagram: {
    nombre: "Instagram", url: URL_COMPOSITOR.instagram,
    sesion: /instagram\.com\/(accounts\/login|challenge|accounts\/suspended|accounts\/onetap)/i,
    abrir: [...aria("New post", "Nueva publicación", "Create", "Crear")],
    texto: [...aria("Write a caption...", "Escribe un pie de foto o video...", "Escribe un pie de foto o vídeo...", "Escribe un pie de foto..."), '[role="dialog"] [contenteditable="true"][role="textbox"]', '[role="dialog"] div[contenteditable="true"]'],
    medio: [...aria("Select from computer", "Seleccionar desde la computadora", "Seleccionar del ordenador"), "::-p-text(Select from computer)", "::-p-text(Seleccionar desde la computadora)", "::-p-text(Seleccionar del ordenador)"],
    archivo: ['[role="dialog"] input[type="file"]', 'form input[type="file"]', 'input[type="file"]'],
    progreso: ['[role="dialog"] [role="progressbar"]', '[role="progressbar"]'],
    siguiente: aria("Next", "Siguiente"),
    publicar: [...aria("Share", "Compartir"), "::-p-text(Share)", "::-p-text(Compartir)"],
    textoTrasArchivo: true, siguienteVeces: 2,
  },
  tiktok: {
    nombre: "TikTok", url: URL_COMPOSITOR.tiktok,
    sesion: /tiktok\.com\/(login|signup)/i,
    abrir: [],
    texto: ['.public-DraftEditor-content[contenteditable="true"]', '[contenteditable="true"][role="combobox"]', '[contenteditable="true"][role="textbox"]', '[contenteditable="true"]'],
    medio: [...aria("Select video", "Seleccionar video", "Selecciona un video"), "::-p-text(Select video)", "::-p-text(Seleccionar video)"],
    archivo: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    progreso: ['[role="progressbar"]', '[aria-busy="true"]'],
    siguiente: [],
    publicar: [...aria("Post", "Publicar"), 'button[data-e2e="post_video_button"]', "::-p-text(Post)", "::-p-text(Publicar)"],
    textoTrasArchivo: true, siguienteVeces: 0, limpiarTexto: true,
  },
  youtube: {
    nombre: "YouTube Studio", url: URL_COMPOSITOR.youtube,
    sesion: /studio\.youtube\.com\/(signin|channel\/[^/]+\/videos\/upload)/i,
    abrir: [...aria("Create", "Crear"), "::-p-text(Create)", "::-p-text(Crear)"],
    texto: ['#textbox[aria-label*="title" i]', '#textbox[aria-label*="título" i]', '[contenteditable="true"][aria-label*="Title" i]', '[contenteditable="true"][aria-label*="Título" i]', 'textarea[aria-label*="Description" i]', 'textarea[aria-label*="Descripción" i]'],
    medio: [...aria("Upload videos", "Subir videos", "Subir vídeos")],
    archivo: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    progreso: ['[role="progressbar"]', '[aria-busy="true"]'],
    siguiente: [...aria("Next", "Siguiente")],
    publicar: [...aria("Publish", "Publicar")],
    textoTrasArchivo: true, siguienteVeces: 0, studio: true,
  },
  threads: {
    nombre: "Threads", url: URL_COMPOSITOR.threads,
    sesion: /threads\.(?:net|com)\/(login|accounts\/login)/i,
    abrir: [...aria("New thread", "Nuevo hilo", "Create", "Crear"), "::-p-text(Start a thread)", "::-p-text(Iniciar un hilo)"],
    texto: ['[role="dialog"] [contenteditable="true"][role="textbox"]', '[contenteditable="true"][role="textbox"]', 'textarea'],
    medio: [], archivo: ['input[type="file"]'], progreso: ['[role="progressbar"]'],
    siguiente: [], publicar: [...aria("Post", "Publicar"), "::-p-text(Post)", "::-p-text(Publicar)"],
  },
};

export type StudioPrivacy = "private" | "unlisted" | "public";
export interface YoutubeStudioOpts { file:string; title:string; description:string; privacy:StudioPrivacy; madeForKids:boolean; publish:boolean; resumeExisting?:boolean }
export interface YoutubeStudioEvidence { success:boolean; id?:string; url?:string }
export function evidenciaYoutubeStudio(texto:string,links:string[]):YoutubeStudioEvidence{
  const success=/video (?:published|publicado|saved|guardado)|video se public[oó]|cambios guardados|publicaci[oó]n (?:realizada|completada)/i.test(texto);
  const url=links.find(h=>/^(https:\/\/youtu\.be\/|https:\/\/www\.youtube\.com\/(?:watch\?v=|shorts\/))[\w-]{11}/i.test(h));
  const id=url?/(?:youtu\.be\/|[?&]v=|\/shorts\/)([\w-]{11})/.exec(url)?.[1]:undefined;
  return {success:success&&!!id,...(id?{id}:{}),...(url?{url}:{})};
}
export interface YoutubeStudioActions {
  openUpload():Promise<void>; upload(file:string):Promise<void>; title(value:string):Promise<void>; description(value:string):Promise<void>;
  audience(madeForKids:boolean):Promise<void>; next():Promise<void>; openVisibility():Promise<"wizard"|"editor">; privacy(value:StudioPrivacy):Promise<void>;
  publish():Promise<void>; save():Promise<void>; confirm():Promise<YoutubeStudioEvidence>;
}
/** Secuencia del wizard Studio sin acoplarla al navegador, para pruebas con doble puro. */
export async function publicarYoutubeStudio(actions:YoutubeStudioActions,o:YoutubeStudioOpts):Promise<YoutubeStudioEvidence>{
  if((!o.resumeExisting&&!o.file)||!o.title.trim()||o.title.length>100)throw new Error("YouTube Studio necesita un archivo y un título de hasta 100 caracteres.");
  if(typeof o.madeForKids!=="boolean")throw new Error("YouTube exige elegir explícitamente si el video está hecho para niños.");
  if(!["private","unlisted","public"].includes(o.privacy))throw new Error("Elige explícitamente la visibilidad del video.");
  let mode:"wizard"|"editor"="wizard";
  if(o.resumeExisting)mode=await actions.openVisibility();
  else {await actions.openUpload();await actions.upload(o.file);}
  if(mode==="wizard"){
    await actions.title(o.title); await actions.description(o.description);
    await actions.audience(o.madeForKids);
  }
  // Detalles → elementos del video → comprobaciones → visibilidad.
  if(mode==="wizard")for(let i=0;i<3;i++)await actions.next();
  await actions.privacy(o.privacy);
  if(!o.publish)return {success:false};
  if(mode==="editor")await actions.save();else await actions.publish();
  return actions.confirm();
}

function youtubeStudioActions(page:Page,timeoutMs:number,uploadMs:number):YoutubeStudioActions{
  const find=async(alts:string[],label:string,visible=true)=>{
    const r=await primero(page,alts,timeoutMs,visible);
    if(!r)throw new Error("YouTube Studio: no encontré "+label+" ("+alts.slice(0,3).join(" · ")+").");
    return r.el;
  };
  const escribir=async(alts:string[],value:string,label:string)=>{
    const el=await find(alts,label);await el.click();
    await page.keyboard.down("Control");await page.keyboard.press("KeyA");await page.keyboard.up("Control");
    await page.keyboard.sendCharacter(value);
  };
  const next=aria("Next","Siguiente");
  const privacySelectors:Record<StudioPrivacy,string[]>={
    public:[...aria("Public","Público","Pública"),"::-p-text(Public)","::-p-text(Público)","::-p-text(Pública)"],
    unlisted:[...aria("Unlisted","No listado"),"::-p-text(Unlisted)","::-p-text(No listado)"],
    private:[...aria("Private","Privado","Privada"),"::-p-text(Private)","::-p-text(Privado)","::-p-text(Privada)"],
  };
  return {
    openUpload:async()=>{const el=await find(REDES.youtube.medio,"la acción Subir videos");await el.click();},
    upload:async file=>{const el=await find(REDES.youtube.archivo,"el selector de video",false);await (el as unknown as import("puppeteer-core").ElementHandle<HTMLInputElement>).uploadFile(file);await primero(page,REDES.youtube.progreso,Math.min(uploadMs,5000),true);const end=Date.now()+uploadMs;while(await algunoVisible(page,REDES.youtube.progreso)){if(Date.now()>end)throw new Error("YouTube Studio sigue subiendo el video; no se publicó.");await sleep(500);}},
    title:value=>escribir(['#title-textarea #textbox','#title-textarea [contenteditable="true"]','#textbox[aria-label*="Añade un título que describa tu vídeo" i]','#textbox[aria-label*="title" i]','#textbox[aria-label*="título" i]'],value,"el título del video"),
    description:value=>escribir(['#description-textarea #textbox','#description-textarea [contenteditable="true"]','#textbox[aria-label*="Cuenta a los usuarios de qué va tu vídeo" i]','#textbox[aria-label*="description" i]','#textbox[aria-label*="descripción" i]'],value,"la descripción"),
    audience:async kids=>{const choices=kids?[...aria("Yes, it's made for kids","Sí, está creado para niños"),"::-p-text(Yes, it's made for kids)","::-p-text(Sí, está creado para niños)"]:[...aria("No, it's not made for kids","No, no está creado para niños"),"::-p-text(No, it's not made for kids)","::-p-text(No, no está creado para niños)"];await (await find(choices,"la audiencia indicada para niños")).click();},
    next:async()=>{await (await find(next,"el botón Siguiente")).click();await sleep(250);},
    openVisibility:async()=>{const n=await primero(page,next,0,true);if(n)return "wizard";const tab=await find([...aria("Visibility","Visibilidad"),"::-p-text(Visibility)","::-p-text(Visibilidad)"],"la sección Visibilidad");await tab.click();return "editor";},
    privacy:async value=>{await (await find(privacySelectors[value],"la opción de visibilidad "+value)).click();},
    publish:async()=>{await (await find([...aria("Publish","Publicar")],"el botón Publicar")).click();},
    save:async()=>{await (await find([...aria("Save","Guardar"),"::-p-text(Save)","::-p-text(Guardar)"],"el botón Guardar")).click();},
    confirm:async()=>{
      const until=Date.now()+uploadMs;let observed:YoutubeStudioEvidence={success:false};
      while(Date.now()<until){
        const state=await page.evaluate(()=>({text:(document.body?.innerText??"").replace(/\s+/g," "),links:Array.from(document.querySelectorAll("a[href]")).filter(a=>{const r=a.getBoundingClientRect();return r.width>0&&r.height>0}).map(a=>({href:(a as HTMLAnchorElement).href,text:(a as HTMLElement).innerText}))})).catch(()=>({text:"",links:[]}));
        observed=evidenciaYoutubeStudio(state.text,state.links.map(x=>x.href));
        if(observed.success)return observed;
        await sleep(500);
      }
      return observed;
    },
  };
}

export async function evidenciaPublicacionSocial(page:Page,red:string,timeoutMs:number,clock:{now?:()=>number;wait?:(ms:number)=>Promise<void>}={},linksAnteriores:string[]=[]):Promise<YoutubeStudioEvidence>{
  const host:Record<string,RegExp>={linkedin:/linkedin\.com\/(?:feed\/update|posts\/)/i,instagram:/instagram\.com\/(?:p|reel)\/[^/]+/i,facebook:/facebook\.com\/.*\/(?:posts|videos|reel)\/|facebook\.com\/watch\?v=/i,tiktok:/tiktok\.com\/@[^/]+\/video\/\d+/i,threads:/threads\.(?:net|com)\/@[^/]+\/post\/[^/]+/i};
  const successText:Record<string,RegExp>={linkedin:/post (?:was )?(?:published|shared)|publicaci[oó]n (?:publicada|compartida)/i,instagram:/your post has been shared|tu publicaci[oó]n se ha compartido|publicaci[oó]n compartida/i,facebook:/post (?:was )?(?:published|shared)|publicaci[oó]n (?:publicada|compartida)/i,tiktok:/video (?:has been )?posted|video publicado|publicaci[oó]n enviada/i,threads:/thread (?:was )?posted|hilo publicado|publicaci[oó]n compartida/i};
  const now=clock.now??Date.now,wait=clock.wait??sleep,until=now()+Math.max(0,Math.min(timeoutMs,30_000));let link="";
  while(now()<until){
    const state=await page.evaluate(()=>({text:(document.body?.innerText??"").replace(/\s+/g," "),links:Array.from(document.querySelectorAll("a[href]")).filter(a=>{const r=a.getBoundingClientRect();return r.width>0&&r.height>0}).map(a=>(a as HTMLAnchorElement).href)})).catch(()=>({text:"",links:[]}));
    link=state.links.find(h=>!linksAnteriores.includes(h)&&host[red]?.test(h))??link;
    if(link&&successText[red]?.test(state.text)){
      const found=/(?:video\/|post\/|p\/|reel\/|update\/)([^/?#]+)|[?&]v=([^&]+)/i.exec(link),id=found?.[1]??found?.[2];
      return {success:true,id,url:link};
    }
    await wait(500);
  }
  return {success:false,...(link?{url:link}: {})};
}
/** Lo que se ve cuando una página pide a una persona: CAPTCHAs conocidos, desafíos de Cloudflare/PerimeterX y el deslizador de TikTok. Mismo criterio que la tarjeta Navegador. */
const SELECTOR_VERIFICACION = 'input[autocomplete="one-time-code"], iframe[src*="recaptcha" i], iframe[src*="hcaptcha" i], iframe[src*="turnstile" i], iframe[src*="arkoselabs" i], [id^="captcha-verify" i], [id^="captcha_container" i], [id^="cf-chl-" i], #px-captcha, [class~="captcha_verify_container"], [class*="captcha-verify" i], [data-sitekey]';
type Bloqueo = "sesion" | "verificacion" | null;
/** ¿La página está pidiendo a la persona? «sesion»: campo de contraseña visible o dirección de inicio de sesión; «verificacion»: CAPTCHA o desafío. Solo mira: nunca toca nada. */
async function bloqueoDe(page: Page, pre?: Preajuste): Promise<Bloqueo> {
  const r = await page.evaluate((sel: string) => {
    const vis = (el: Element) => { const b = el.getBoundingClientRect(), st = getComputedStyle(el); return b.width > 1 && b.height > 1 && st.visibility !== "hidden" && st.display !== "none" && st.opacity !== "0"; };
    const pw = Array.from(document.querySelectorAll('input[type="password"]')).some(vis);
    const widget = Array.from(document.querySelectorAll(sel)).some(vis);
    const txt = (document.body?.innerText ?? "").replace(/\s+/g, " ").trim();
    return { pw, widget, corto: (document.body?.innerText ?? "").trim().slice(0, 1600), txt: txt.slice(0, 4000) };
  }, SELECTOR_VERIFICACION).catch(() => undefined);
  if (!r) return null;
  if (r.pw || (pre && pre.sesion.test(page.url()))) return "sesion";
  if (esVerificacionVisible({ widget: r.widget, texto: r.corto }) || looksBlocked(r.txt)) return "verificacion";
  return null;
}

const MEDIA_EXT = [".mp4", ".mov", ".webm", ".jpg", ".jpeg", ".png", ".webp"];
const homeish = (p: string) => path.resolve(p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p);
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40);

/** El primer selector de la lista que aparezca (en orden de preferencia) antes del plazo. `visible`: debe verse en pantalla (los botones y cuadros; el campo de archivo suele estar oculto). */
export async function primero(page: Page, alts: string[], ms: number, visible: boolean): Promise<{ el: Handle; sel: string } | null> {
  const fin = Date.now() + ms;
  for (;;) {
    for (const sel of alts) {
      const el = await page.$(sel).catch(() => null) as Handle | null;
      if (el && (!visible || await el.boundingBox().then(b => !!b && b.width > 0 && b.height > 0, () => false))) return { el, sel };
    }
    if (Date.now() >= fin) return null;
    await sleep(250);
  }
}
const algunoVisible = async (page: Page, alts: string[]) => !!(await primero(page, alts, 0, true));

/** Lanza el Chrome o Edge instalado con un perfil de navegador propio (la sesión vive ahí). Lo comparten la publicación web y la tarjeta Navegador (src/runner/navegador.ts). */
export async function lanzarConPerfil(o: { exe: string; profile: string; visible: boolean; ms: number }) {
  await fs.promises.mkdir(o.profile, { recursive: true });
  const { default: puppeteer } = await import("puppeteer-core");
  // Un navegador anterior con el MISMO perfil puede estar terminando de cerrarse (con el equipo cargado tarda unos segundos): se reintenta en vez de fallar.
  const hasta = Date.now() + 30_000;
  for (;;) {
    try { return await puppeteer.launch({ executablePath: o.exe, headless: !o.visible, userDataDir: o.profile, protocolTimeout: o.ms * 2, timeout: Math.max(o.ms, 20_000), args: ["--no-first-run", "--no-default-browser-check", "--disable-features=Translate"] }); }
    catch (e) {
      const msg = String((e as Error).message);
      if (/already running/i.test(msg) && Date.now() < hasta) { await sleep(400); continue; }
      throw new Error(`No pude abrir el navegador con el perfil "${o.profile}". Si ese perfil está en uso por otra ventana, ciérrala y vuelve a intentar. (${msg.split("\n")[0].trim()})`);
    }
  }
}

export async function composeOnPage(o: ComposeOpts): Promise<ComposeResult> {
  const red = String(o.red ?? "").trim().toLowerCase(), pre = red ? REDES[red] : undefined;
  if (red && !pre) throw new Error(`No conozco la red «${o.red}» (preajustes: ${Object.keys(REDES).join(", ")}). Déjala vacía y escribe la dirección y los selectores a mano.`);
  if(o.resumeExisting&&!pre?.studio)return {estado:"parcial",url:String(o.url??""),archivo:"",texto:o.text??"",perfil:String(o.profile??""),nota:"No se repitió la carga porque este compositor no tiene adaptador para reanudar videos existentes.",motivo:"La reanudación solo está implementada para YouTube Studio."};
  const resumeId=String(o.existingVideoId??"").trim();
  if(pre?.studio&&o.resumeExisting&&(!/^[\w-]{11}$/.test(resumeId)))return {estado:"parcial",url:pre.url,archivo:"",texto:o.text??"",perfil:String(o.profile??""),nota:"No se reanudó la carga: falta el ID confirmado del video existente.",motivo:"No se puede volver a subir a ciegas sin el ID del video creado."};
  const rawUrl = pre?.studio&&o.resumeExisting ? "https://studio.youtube.com/video/"+resumeId+"/edit" : String(o.url ?? "").trim() || pre?.url || "";
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`La dirección del compositor no es válida: "${rawUrl}".`);
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))) throw new Error("La dirección del compositor debe empezar con https:// (solo se permite http:// hacia este mismo equipo).");
  if (!o.page && !String(o.profile ?? "").trim()) throw new Error("Falta el perfil del navegador: una carpeta donde ya iniciaste sesión (por ejemplo ~/Pradera/perfiles/redes). Pradera nunca escribe tu usuario ni tu contraseña.");
  const profile = homeish(o.profile ?? "");
  const file = !o.resumeExisting&&o.file ? homeish(o.file) : "";
  if (file) {
    if (!MEDIA_EXT.includes(path.extname(file).toLowerCase())) throw new Error(`El archivo a subir "${path.basename(file)}" no es un video o imagen admitido (${MEDIA_EXT.join(", ")}).`);
    if (!fs.existsSync(file)) throw new Error(`No existe el archivo a subir: ${file}`);
  }
  if (pre?.textoTrasArchivo && !file && !o.resumeExisting) throw new Error(`${pre.nombre} necesita un video o una imagen: sin archivo no aparece el cuadro de texto. Completa «Video o imagen a subir».`);
  if (pre?.studio && ((!o.resumeExisting&&!/\.mp4$/i.test(file)) || !o.title?.trim() || o.title.length>100 || !o.privacy || typeof o.madeForKids!=="boolean")) throw new Error("YouTube Studio necesita un MP4, título de hasta 100 caracteres, audiencia explícita y visibilidad elegida.");
  const exe = o.page ? "" : findBrowser(o.browser);
  if (!o.page && !exe) throw new Error("Hace falta Google Chrome o Microsoft Edge instalado para preparar la publicación.");
  const log = o.log ?? (() => undefined), ms = o.timeoutMs ?? 30_000, visible = o.visible !== false, uploadMs = o.uploadMs ?? 300_000;
  const esperaMs = Math.max(0, o.esperarPersonaMs ?? 0), puedeEsperar = esperaMs > 0 && (visible || !!o.esperarOculto);
  let esperas = 0;
  const navMs = o.navMs ?? ms;
  const browser = o.page ? undefined : await lanzarConPerfil({ exe:exe!, profile, visible, ms: navMs });
  let leaveOpen = false;
  const pasos: string[] = [];
  try {
    const page = o.page ?? await browser!.newPage();
    page.setDefaultTimeout(ms);
    let n = 0;
    /** Un paso con nombre: queda en el registro; si falla deja una captura de la página y dice cuál falló. */
    const paso = async <T>(nombre: string, fn: () => Promise<T>): Promise<T> => {
      n++;
      log(`paso ${n} · ${nombre}`);
      try {
        const r = await fn();
        pasos.push(`${n}. ${nombre}: ok`);
        return r;
      } catch (e) {
        leaveOpen = visible;
        let shot = "";
        try {
          const dir = o.shotsDir ?? path.join(profile, "pradera-capturas");
          await fs.promises.mkdir(dir, { recursive: true });
          shot = path.join(dir, `publicacion-${slug(nombre)}-${Date.now()}.png`);
          await page.screenshot({ path: shot });
        } catch {
          shot = "";
        }
        pasos.push(`${n}. ${nombre}: FALLÓ`);
        throw new Error(`${(e as Error).message}${pre ? ` [paso ${n}: ${nombre}]` : ""}${shot ? ` Dejé una captura de cómo estaba la página en: ${shot}` : ""}`);
      }
    };
    await paso(`abrir ${u.host}`, async () => {
      await page.goto(u.href, { waitUntil: "domcontentloaded", timeout: navMs }).catch((e: unknown) => {
        throw new Error(`No pude abrir ${u.host}: ${String((e as Error).message).split("\n")[0]}`);
      });
      await sleep(900);
    });
    const quien = pre?.nombre ?? u.host, minutos = Math.max(1, Math.round(esperaMs / 60_000));
    const detenido = (b: Exclude<Bloqueo, null>) => b === "sesion"
      ? `${quien} pide iniciar sesión. Pradera nunca escribe usuarios ni contraseñas: inicia sesión tú en la ventana que quedó abierta (queda guardada en el perfil «${profile}») y vuelve a ejecutar el flujo.`
      : `${u.host} pide comprobar que eres una persona (verificación o CAPTCHA). Pradera no la salta: resuélvela tú en la ventana abierta y vuelve a ejecutar.`;
    /**
     * Si la página pide a la persona, la espera: avisa una vez, mira cada 2 s sin tocar nada y sigue cuando ya no lo pide.
     * Tras un inicio de sesión vuelve a la página de crear publicación (el sitio suele dejarte en el inicio). Sin espera permitida, se detiene como siempre.
     */
    const vigilar = async (): Promise<void> => {
      let b = await bloqueoDe(page, pre);
      if (!b) return;
      if (!puedeEsperar) throw new Error(detenido(b));
      const fin = Date.now() + esperaMs;
      while (b) {
        const motivo: Exclude<Bloqueo, null> = b, que =motivo === "sesion" ? "iniciar sesión" : "resolver una verificación (CAPTCHA)";
        leaveOpen = visible;
        log(`${quien} pide ${que}: aviso y espero a la persona hasta ${minutos} min. Pradera no la resuelve ni escribe nada ahí.`);
        try { await o.alPedirPersona?.({ motivo, red: quien, host: u.host, perfil: profile, minutos }); } catch (e) { log(`no pude avisar: ${String((e as Error)?.message ?? e).split("\n")[0]}`); }
        while ((b = await bloqueoDe(page, pre)) === motivo) {
          if (Date.now() >= fin) throw new Error(`Pasaron ${minutos} min y ${quien} sigue pidiendo ${que}. Pradera no la salta: resuélvela en la ventana abierta y retoma el flujo.`);
          await sleep(2000);
        }
        esperas++;
        log(`la persona terminó de ${que}; sigo`);
        if (motivo === "sesion" && !b) {
          await page.goto(u.href, { waitUntil: "domcontentloaded", timeout: navMs }).catch(() => undefined);
          await sleep(900);
          b = await bloqueoDe(page, pre);
        }
        if (b && Date.now() >= fin) throw new Error(detenido(b));
      }
    };
    await paso("comprobar la sesión", vigilar);
    if(pre?.studio){
      let evidence:YoutubeStudioEvidence;
      try { evidence=await publicarYoutubeStudio(youtubeStudioActions(page,ms,uploadMs),{file,title:o.title!,description:o.text??"",privacy:o.privacy!,madeForKids:o.madeForKids!,publish:!!o.publish,resumeExisting:!!o.resumeExisting}); }
      catch(e) {
        leaveOpen=visible;
        const fromUrl=/\/video\/([\w-]{11})(?:\/|$)/.exec(page.url())?.[1],videoUrl=fromUrl?"https://www.youtube.com/watch?v="+fromUrl:undefined;
        return {estado:"parcial",url:u.href,archivo:file,texto:o.text??"",perfil:profile,id:resumeId||fromUrl,urlVideo:videoUrl,nota:"YouTube Studio no completó todos los pasos; el navegador quedó abierto.",motivo:(e as Error).message,pasos,esperas};
      }
      if(!o.publish)return {estado:"listo",url:u.href,archivo:file,texto:o.text??"",perfil:profile,nota:"YouTube Studio quedó preparado con audiencia y visibilidad elegidas; pulsa Publicar tras revisar.",pasos,esperas};
      if(evidence.success&&evidence.id&&evidence.url&&o.privacy==="public")return {estado:"publicado",url:u.href,archivo:file,texto:o.text??"",perfil:profile,id:evidence.id,urlVideo:evidence.url,privacidad:o.privacy,nota:"YouTube Studio confirmó publicación pública y mostró el ID y la URL del video.",pasos,esperas};
      return {estado:"parcial",url:u.href,archivo:file,texto:o.text??"",perfil:profile,id:evidence.id??resumeId,urlVideo:evidence.url??(resumeId?"https://www.youtube.com/watch?v="+resumeId:undefined),privacidad:o.privacy,nota:"Se pulsó Publicar, pero no quedó confirmada una publicación pública con éxito, ID y URL visibles.",motivo:o.privacy!=="public"?"La visibilidad elegida no es pública.":"Faltó evidencia visible conjunta de confirmación e ID/URL.",pasos,esperas};
    }
    // alternativas por paso: lo que escribió quien armó el flujo manda; luego las del preajuste
    const selTexto = [...o.selText ? [o.selText] : [], ...pre?.texto ?? (o.selText ? [] : ["textarea"])];
    const selArchivo = [...o.selFile ? [o.selFile] : [], ...pre?.archivo ?? (o.selFile ? [] : ['input[type="file"]'])];
    const lista = (a: string[]) => a.length === 1 ? a[0] : `${a.slice(0, 3).join(" · ")}${a.length > 3 ? " …" : ""}`;
    /** Instagram: el cuadro «abierto» se reconoce por el botón VISIBLE de elegir archivo, no por el texto (el campo de archivo suele existir oculto antes de abrir). */
    const cuadroListo = async (espera: number) => !!(await primero(page, pre?.textoTrasArchivo ? pre.medio : selTexto, espera, true));
    if (pre && pre.abrir.length && !o.resumeExisting) {
      await paso("abrir el cuadro de publicación", async () => {
        if (await cuadroListo(1500)) return;
        const b = await primero(page, pre.abrir, ms / 2, true);
        if (!b) throw new Error(`No encontré el botón para empezar una publicación en ${pre.nombre} (${lista(pre.abrir)}). Puede que la página haya cambiado.`);
        await b.el.click();
        if (!await cuadroListo(ms)) throw new Error(pre.textoTrasArchivo ? `Pulsé «crear» pero no apareció dónde elegir el archivo (${lista(pre.medio)}).` : `Pulsé «empezar una publicación» pero no apareció el cuadro de texto (${lista(selTexto)}).`);
      });
    }
    if (file) {
      await paso(`adjuntar ${/\.(mp4|mov|webm)$/i.test(file) ? "el video" : "la imagen"}`, async () => {
        let inp = await primero(page, selArchivo, pre ? 2000 : ms, false);
        if (!inp && pre) {
          const b = await primero(page, pre.medio, ms / 3, true);
          if (b) {
            await Promise.race([page.waitForFileChooser({ timeout: ms / 3 }).then(async (c) => {
              await c.accept([file]);
              return true;
            }).catch(() => false), b.el.click().then(() => sleep(ms / 3))]);
          }
          inp = await primero(page, selArchivo, 1500, false);
          if (!inp) {
            log("archivo cargado en el compositor: " + path.basename(file));
            return;
          }
        }
        if (!inp) throw new Error(`No encontré el campo para subir el archivo (${lista(selArchivo)}). Los sitios cambian su página: ajusta «Selector del archivo» en la tarjeta.`);
        await (inp.el as unknown as import("puppeteer-core").ElementHandle<HTMLInputElement>).uploadFile(file);
        log(`archivo cargado en el compositor: ${path.basename(file)}`);
      });
      if (pre) {
        await paso("esperar a que termine de subir y procesar", async () => {
          const t0 = Date.now();
          await primero(page, pre.progreso, 4000, true);
          while (await algunoVisible(page, pre.progreso)) {
            if (Date.now() - t0 > uploadMs) throw new Error(`El video sigue subiéndose después de ${Math.round(uploadMs / 1000)} segundos (la barra de progreso no desaparece). Revisa tu conexión o espera y vuelve a ejecutar.`);
            await sleep(500);
          }
          if (pre.siguienteVeces === undefined) {
            const sig = await primero(page, pre.siguiente, 2500, true);
            if (sig) {
              await sig.el.click();
              log("subida lista; pulsé «Siguiente» del editor de medios");
            }
          } else {
            for (let i = 0; i < pre.siguienteVeces; i++) {
              if (await primero(page, selTexto, 800, true)) break;
              const sig = await primero(page, pre.siguiente, ms / 3, true);
              if (!sig) break;
              await sig.el.click();
              log(`pulsé «Siguiente» (${i + 1} de ${pre.siguienteVeces})`);
              await sleep(700);
            }
          }
          if (!await primero(page, selTexto, ms, true)) throw new Error(`Terminó la subida pero no ${pre.textoTrasArchivo ? "apareció" : "volvió"} el cuadro de texto (${lista(selTexto)}).`);
        });
      }
      await paso("revisar si la página pide a la persona", vigilar);     // TikTok e Instagram suelen pedir la verificación justo al subir
    }
    if (o.text) {
      await paso("escribir el texto", async () => {
        const t = await primero(page, selTexto, ms, !!pre);
        if (!t) throw new Error(`No encontré el cuadro de texto (${lista(selTexto)}). Ajusta «Selector del texto» en la tarjeta.`);
        const kind = await t.el.evaluate(x => ({ type: (x as HTMLInputElement).type ?? "", tag: x.tagName }));
        if (String(kind.type).toLowerCase() === "password") throw new Error("El selector del texto apunta a un campo de contraseña: Pradera no escribe ahí.");
        await t.el.click();
        if (pre?.limpiarTexto) {
          await page.keyboard.down("Control"); await page.keyboard.press("KeyA"); await page.keyboard.up("Control");
          await page.keyboard.press("Backspace");
        }
        if (pre) {
          const ls = o.text!.split(/\r?\n/);
          for (let i = 0; i < ls.length; i++) {
            if (i) await page.keyboard.press("Enter");
            if (ls[i]) await page.keyboard.sendCharacter(ls[i]);
          }
        } else await page.keyboard.sendCharacter(o.text!);
        log("texto escrito en el compositor");
      });
    }
    if (o.publish) {
      const alts = [...o.selPublish ? [o.selPublish] : [], ...pre?.publicar ?? []];
      if (!alts.length) throw new Error("Falta el «Selector del botón Publicar».");
      await paso("revisar si la página pide a la persona antes de publicar", vigilar);
      let linksAnteriores:string[]=[];
      await paso("pulsar Publicar (había aprobación humana)", async () => {
        const btn = await primero(page, alts, ms, true);
        if (!btn) throw new Error(`No encontré el botón de publicar (${lista(alts)}).`);
        linksAnteriores=await page.evaluate(()=>Array.from(document.querySelectorAll("a[href]")).map(a=>(a as HTMLAnchorElement).href)).catch(()=>[]);
        // TikTok deja el botón deshabilitado mientras procesa el video: se espera a que se habilite (mismo tope que la subida)
        const t0 = Date.now();
        while (await btn.el.evaluate(x => (x as HTMLButtonElement).disabled === true || x.getAttribute("aria-disabled") === "true").catch(() => false)) {
          if (Date.now() - t0 > uploadMs) throw new Error(`El botón de publicar sigue deshabilitado después de ${Math.round(uploadMs / 1000)} segundos (la red aún procesa el archivo).`);
          await sleep(500);
        }
        await btn.el.click();
        await sleep(1200);
        log("botón Publicar pulsado (había aprobación humana)");
      });
      const evidence=await evidenciaPublicacionSocial(page,red,Math.min(uploadMs,30_000),{},linksAnteriores);
      if(evidence.success&&evidence.url)return {estado:"publicado",url:u.href,archivo:file,texto:o.text??"",perfil:profile,id:evidence.id,urlVideo:evidence.url,nota:"La red mostró confirmación de publicación y URL visible.",pasos,esperas};
      return {estado:"parcial",url:u.href,archivo:file,texto:o.text??"",perfil:profile,id:evidence.id,urlVideo:evidence.url,nota:"Se pulsó Publicar, pero no apareció una confirmación con una URL del post visible.",motivo:"Faltó evidencia visible de éxito y URL del post.",pasos,esperas};
    }
    n++;
    pasos.push(`${n}. detenerse antes de Publicar: ok`);
    log(`paso ${n} · detenerse: el botón «Publicar» lo pulsas tú`);
    leaveOpen = visible;
    return { estado: "listo", url: u.href, archivo: file, texto: o.text ?? "", perfil: profile, nota: visible ? "El compositor quedó abierto con el archivo y el texto. Revisa y pulsa «Publicar» tú." : "Compositor preparado (ventana oculta, sin publicar).", pasos, esperas };
  } finally {
    if (leaveOpen && browser) {
      try {
        await browser.disconnect();
      } catch {
      }
    } else if(browser) await closeBrowser(browser);
  }
}
