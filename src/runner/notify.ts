import * as vscode from "vscode";
import type { ChannelsConfig, ChannelsInfo } from "../types";
import { LI_BASE, publishLinkedInVideo, probeLinkedIn, linkedinHeaders, buildLinkedInPost, scrub, type LinkedInPostResult } from "./linkedin";
import { iniciarLinkedIn, identidadLinkedIn, LI_REDIRECT, validarAppLinkedIn, type ConexionLinkedIn, type LinkedInApp, type LinkedInGrant } from "./linkedinOAuth";
export { linkedinHeaders, buildLinkedInPost };

/**
 * Canales de aviso fuera del IDE: WhatsApp y correo. Se configuran una vez (Tools y MCP → Canales de aviso)
 * y cualquier tarjeta "Avisar" los usa indicando solo el destinatario.
 *  - WhatsApp "cloud": WhatsApp Cloud API de Meta (token + id del número emisor).
 *  - WhatsApp "webhook": POST {to, message} a una URL tuya (n8n, Evolution API, un gateway propio). El token, si hay, va como Bearer.
 *  - Correo: SMTP (contraseña de aplicación).
 * Config en globalState; secretos en SecretStorage (`pradera:channel:<canal>`).
 */
export class Notifier {
  private conexionLinkedIn?: ConexionLinkedIn;
  private errorLinkedIn?: string;
  private intentoLinkedIn=0;
  private iniciandoLinkedIn?: number;
  private colaLinkedIn: Promise<void> = Promise.resolve();
  private cambiosLinkedIn=0;
  private readonly _onChange = new vscode.EventEmitter<void>();
  readonly onChange = this._onChange.event;
  constructor(private ctx: Pick<vscode.ExtensionContext, "globalState" | "secrets">, private iniciarConexionLinkedIn: typeof iniciarLinkedIn = iniciarLinkedIn, private cuenta?: string) {}
  private get configKey() { return this.cuenta ? `pradera:account:${this.cuenta}:channels` : "channels"; }
  private get liSecret() { return this.key("linkedin") + ":clientSecret"; }
  private get liFecha() { return this.key("linkedin") + ":savedAt"; }
  private get cambiandoLinkedIn() {return !!this.conexionLinkedIn || this.iniciandoLinkedIn!==undefined || this.cambiosLinkedIn>0;}

  get config(): ChannelsConfig { return this.ctx.globalState.get<ChannelsConfig>(this.configKey, {}); }
  private key(ch: "whatsapp" | "email" | "linkedin") { return this.cuenta ? `pradera:account:${this.cuenta}:${ch}` : `pradera:channel:${ch}`; }

  async save(c: ChannelsConfig) {
    const clean: ChannelsConfig = {};
    if (c.whatsapp && (c.whatsapp.phoneId || c.whatsapp.url)) clean.whatsapp = { mode: c.whatsapp.mode === "webhook" ? "webhook" : "cloud", phoneId: c.whatsapp.phoneId?.trim() || undefined, url: c.whatsapp.url?.trim() || undefined };
    if (c.email && c.email.host && c.email.user) clean.email = { host: c.email.host.trim(), port: Number(c.email.port) || undefined, user: c.email.user.trim(), from: c.email.from?.trim() || undefined };
    if (c.linkedin && (c.linkedin.author || c.linkedin.url || c.linkedin.clientId)) clean.linkedin = { mode: c.linkedin.mode === "webhook" ? "webhook" : "api", author: c.linkedin.author?.trim() || undefined, url: c.linkedin.url?.trim() || undefined, version: c.linkedin.version?.trim() || undefined,
      clientId:c.linkedin.clientId?.trim() || undefined,redirectUri:c.linkedin.redirectUri?.trim() || undefined,nombre:c.linkedin.nombre,expiresAt:c.linkedin.expiresAt,scopes:c.linkedin.scopes };
    await this.ctx.globalState.update(this.configKey, clean); this._onChange.fire();
  }
  async askSecret(ch: "whatsapp" | "email" | "linkedin"): Promise<boolean> {
    const intento=this.intentoLinkedIn;
    const v = await vscode.window.showInputBox({ prompt: ch === "whatsapp" ? "Token de WhatsApp (se guarda cifrado en el IDE)" : ch === "linkedin" ? "Token de acceso de LinkedIn con permiso para publicar (se guarda cifrado en el IDE)" : "Contraseña de aplicación del correo (se guarda cifrada en el IDE)", password: true, ignoreFocusOut: true });
    if (!v) return false;
    if(ch==="linkedin")return this.guardarSecretoLinkedIn(this.key(ch),v.trim(),intento,true);
    await this.ctx.secrets.store(this.key(ch), v.trim());
    this._onChange.fire();
    return true;
  }
  async info(): Promise<ChannelsInfo> {
    const c = this.config, wa = c.whatsapp && await this.ctx.secrets.get(this.key("whatsapp")), em = c.email && await this.ctx.secrets.get(this.key("email"));
    const li = await this.ctx.secrets.get(this.key("linkedin"));
    return { ...c, whatsappReady: !!c.whatsapp && (c.whatsapp.mode === "webhook" ? !!c.whatsapp.url : !!c.whatsapp.phoneId && !!wa), emailReady: !!c.email && !!em,
      linkedinReady: !this.cambiandoLinkedIn && !!c.linkedin && (c.linkedin.mode === "webhook" ? !!c.linkedin.url : !!c.linkedin.author && !!li && (!c.linkedin.expiresAt || c.linkedin.expiresAt > Date.now())),
      linkedinConectando:this.cambiandoLinkedIn,linkedinAppSecret:!!(await this.ctx.secrets.get(this.liSecret)),linkedinError:this.errorLinkedIn };
  }

  /** Solo configuración pública: los agentes no pueden establecer ni recuperar credenciales. */
  async prepararLinkedIn(c?: Partial<LinkedInApp>): Promise<string> {
    if (c?.clientId || c?.redirectUri) {
      const app=validarAppLinkedIn({clientId:c.clientId || this.config.linkedin?.clientId || "",redirectUri:c.redirectUri || this.config.linkedin?.redirectUri || LI_REDIRECT});
      if(this.cambiandoLinkedIn) throw new Error("Hay una conexión de LinkedIn pendiente. Cancélala antes de cambiar la app.");
      await this.save({...this.config,linkedin:{...this.config.linkedin,mode:"api",clientId:app.clientId,redirectUri:app.redirect.href}});
    }
    return this.estadoLinkedIn();
  }

  async estadoLinkedIn(): Promise<string> {
    const i=await this.info(), c=i.linkedin;
    return JSON.stringify({canal:"linkedin",modo:c?.mode,listo:i.linkedinReady,videoPorApi:i.linkedinReady && c?.mode==="api",conectando:i.linkedinConectando,clientId:c?.clientId,redirectUri:c?.redirectUri || LI_REDIRECT,autor:c?.author,cuenta:c?.nombre,
      vence:c?.expiresAt ? new Date(c.expiresAt).toISOString() : undefined,claveAppGuardada:i.linkedinAppSecret,error:this.errorLinkedIn,
      falta:i.linkedinReady ? undefined : !c?.clientId ? "Crear app Pradera y guardar su Client ID; habilitar Share on LinkedIn y OpenID Connect." : !i.linkedinAppSecret ? "Guardar Clave de la app en Tools y MCP → LinkedIn (campo cifrado)." : "Pulsar Conectar LinkedIn y autorizar en el navegador."});
  }

  async pedirClaveAppLinkedIn(intento=this.intentoLinkedIn): Promise<boolean> {
    const v=await vscode.window.showInputBox({title:"Clave de la app LinkedIn",prompt:"Client Secret de LinkedIn Developers → tu app → Auth. Se guarda cifrado y no se comparte con los bots.",password:true,ignoreFocusOut:true});
    if(!v?.trim() || intento!==this.intentoLinkedIn)return false;
    return this.guardarSecretoLinkedIn(this.liSecret,v.trim(),intento);
  }

  async conectarLinkedIn(): Promise<string> {
    if(this.cambiandoLinkedIn)return this.estadoLinkedIn();
    const c=this.config.linkedin, app=validarAppLinkedIn({clientId:c?.clientId || "",redirectUri:c?.redirectUri || LI_REDIRECT});
    const intento=++this.intentoLinkedIn;
    this.iniciandoLinkedIn=intento;this.errorLinkedIn=undefined;this._onChange.fire();
    let conexion: ConexionLinkedIn;
    try {
      let secret=await this.ctx.secrets.get(this.liSecret);
      if(intento!==this.intentoLinkedIn)return "Conexión cancelada.";
      if(!secret){
        if(!(await this.pedirClaveAppLinkedIn(intento)))return "No se guardó la clave de la app. No se inició la conexión.";
        if(intento!==this.intentoLinkedIn)return "Conexión cancelada.";
        secret=await this.ctx.secrets.get(this.liSecret);
      }
      if(intento!==this.intentoLinkedIn)return "Conexión cancelada.";
      conexion=await this.iniciarConexionLinkedIn({clientId:app.clientId,redirectUri:app.redirect.href},secret!,u=>Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(u))));
      if(intento!==this.intentoLinkedIn){conexion.cancelar();return "Conexión cancelada.";}
    } finally {if(this.iniciandoLinkedIn===intento)this.iniciandoLinkedIn=undefined;this._onChange.fire();}
    this.conexionLinkedIn=conexion;this._onChange.fire();
    void conexion.resultado.then(async g=>{
      if(intento!==this.intentoLinkedIn || this.conexionLinkedIn!==conexion)return;
      await this.encolarCredencialesLinkedIn(async()=>{
        if(intento!==this.intentoLinkedIn)return;
        const anterior=await this.ctx.secrets.get(this.key("linkedin")), canal=this.config.linkedin;
        const fecha=this.ctx.globalState.get<number>(this.liFecha);
        if(intento!==this.intentoLinkedIn)return;
        const restaurar=async()=>{
          if(anterior===undefined)await this.ctx.secrets.delete(this.key("linkedin"));else await this.ctx.secrets.store(this.key("linkedin"),anterior);
          await this.ctx.globalState.update(this.liFecha,fecha);
          await this.save({...this.config,linkedin:canal});
        };
        try {
          await this.ctx.secrets.store(this.key("linkedin"),g.token);
          if(intento!==this.intentoLinkedIn){await restaurar();return;}
          await this.ctx.globalState.update(this.liFecha,Date.now());
          if(intento!==this.intentoLinkedIn){await restaurar();return;}
          await this.save({...this.config,linkedin:{mode:"api",clientId:app.clientId,redirectUri:app.redirect.href,version:c?.version,author:g.author,nombre:g.nombre,expiresAt:g.expiresAt,scopes:g.scopes}});
          if(intento!==this.intentoLinkedIn){await restaurar();return;}
          void vscode.window.showInformationMessage(`LinkedIn conectado${g.nombre ? `: ${g.nombre}` : ""}. No se publicó nada.`);
        } catch(e){await restaurar();throw e;}
      });
    }).catch(()=>{if(intento===this.intentoLinkedIn)this.errorLinkedIn="No se completó la conexión. Revisa los productos habilitados, la clave de la app y la dirección de retorno; vuelve a conectar.";}).finally(()=>{if(this.conexionLinkedIn===conexion)this.conexionLinkedIn=undefined;this._onChange.fire();});
    return "Se abrió LinkedIn en tu navegador habitual. Autoriza allí la app; Pradera guardará el token cifrado y reconocerá tu perfil automáticamente. No se publicó nada.";
  }

  private encolarCredencialesLinkedIn(fn:()=>Promise<void>): Promise<void> {
    ++this.cambiosLinkedIn;
    const job=this.colaLinkedIn.then(fn).finally(()=>{--this.cambiosLinkedIn;this._onChange.fire();});
    this.colaLinkedIn=job.catch(()=>undefined);return job;
  }
  private async guardarSecretoLinkedIn(key:string, valor:string, intento:number, tokenManual=false):Promise<boolean> {
    let guardado=false;
    await this.encolarCredencialesLinkedIn(async()=>{
      const previo=await this.ctx.secrets.get(key), fecha=this.ctx.globalState.get<number>(this.liFecha), canal=this.config.linkedin;
      if(intento!==this.intentoLinkedIn)return;
      const restaurar=async()=>{if(previo===undefined)await this.ctx.secrets.delete(key);else await this.ctx.secrets.store(key,previo);if(tokenManual){await this.ctx.globalState.update(this.liFecha,fecha);await this.save({...this.config,linkedin:canal});}};
      try {
        await this.ctx.secrets.store(key,valor);
        if(intento!==this.intentoLinkedIn){await restaurar();return;}
        if(tokenManual){await this.ctx.globalState.update(this.liFecha,Date.now());if(canal)await this.save({...this.config,linkedin:{...canal,expiresAt:undefined,scopes:undefined}});}
        if(intento!==this.intentoLinkedIn){await restaurar();return;}
        guardado=true;
      } catch(e){await restaurar();throw e;}
    });
    return guardado;
  }
  cancelarLinkedIn() {++this.intentoLinkedIn;this.iniciandoLinkedIn=undefined;this.conexionLinkedIn?.cancelar();this.conexionLinkedIn=undefined;this.errorLinkedIn=undefined;this._onChange.fire();return this.colaLinkedIn;}
  async desconectarLinkedIn() {
    void this.cancelarLinkedIn();
    await this.encolarCredencialesLinkedIn(async()=>{
      await this.ctx.secrets.delete(this.key("linkedin"));await this.ctx.secrets.delete(this.liSecret);
      await this.ctx.globalState.update(this.liFecha,undefined);
      const c=this.config.linkedin;
      await this.save({...this.config,linkedin:c?.clientId ? {mode:"api",clientId:c.clientId,redirectUri:c.redirectUri,version:c.version} : undefined});
    });
  }
  dispose() {this.cancelarLinkedIn();this._onChange.dispose();}

  /** Dirección base de la API de LinkedIn. Solo las pruebas la cambian (servidor local que imita la API). */
  linkedinBase = LI_BASE;
  /** Esperas del video (solo pruebas). */
  linkedinTiming: { pollMs?: number; maxWaitMs?: number; retryMs?: number; maxBytes?: number } = {};

  /** Publica en LinkedIn: texto y, opcionalmente, una imagen o un video (rutas locales). Devuelve el mensaje; ver `linkedinPublish` para el id. */
  async linkedin(text: string, media?: string | { image?: string; video?: string; videoTitle?: string; log?: (l: string) => void }): Promise<string> {
    return (await this.linkedinPublish(text, media)).mensaje;
  }

  /** ¿Puede publicar por la API? Si no, dice qué falta. */
  private async linkedinApiLista(): Promise<{ author: string; token: string; version?: string } | string> {
    if(this.cambiandoLinkedIn)return "la conexión se está actualizando; espera a que termine antes de publicar";
    const c = this.config.linkedin, token = await this.ctx.secrets.get(this.key("linkedin"));
    if(this.cambiandoLinkedIn)return "la conexión se está actualizando; espera a que termine antes de publicar";
    if (!c) return "el canal no está configurado";
    if (c.mode === "webhook") return "el canal está en modo webhook (el webhook no recibe videos)";
    if (!c.author) return "falta el URN del autor";
    if (!token) return "falta el token";
    if (c.expiresAt && c.expiresAt <= Date.now()) return "la autorización venció: pulsa Conectar LinkedIn para renovarla";
    return { author: c.author, token, version: c.version };
  }

  async linkedinPublish(text: string, media?: string | { image?: string; images?: readonly string[]; video?: string; videoTitle?: string; log?: (l: string) => void }): Promise<LinkedInPostResult> {
    if(this.cambiandoLinkedIn)throw new Error("LinkedIn se está conectando o desconectando. Espera a que termine antes de publicar.");
    const o = typeof media === "string" ? { image: media } : media ?? {};
    const imagePath = o.image, video = o.video, paths = o.images?.length ? [...o.images] : imagePath ? [imagePath] : [];
    if (imagePath && o.images?.length || video && paths.length) throw new Error("Usa solo uno de «image», «images» o «video» para LinkedIn.");
    if (paths.length > 20) throw new Error("LinkedIn admite un máximo de 20 imágenes por publicación.");
    if (video) {
      // elección automática: con la API lista se usa; si no, el error dice las dos salidas
      const lista = await this.linkedinApiLista();
      if (typeof lista === "string") throw new Error(`LinkedIn: ${lista}. Abre Tools y MCP → Canales de aviso → LinkedIn → Conectar LinkedIn. Se conserva el video; al conectar podrás retomar esta tarjeta.`);
      return publishLinkedInVideo({ token: lista.token, author: lista.author, version: lista.version, text, video, title: o.videoTitle, base: this.linkedinBase, log: o.log, ...this.linkedinTiming });
    }
    const c = this.config.linkedin, token = await this.ctx.secrets.get(this.key("linkedin"));
    if (!c) throw new Error("LinkedIn no está configurado: Tools y MCP → Canales de aviso");
    const fs = await import("node:fs/promises"), path = await import("node:path");
    const images = await Promise.all(paths.map(f => fs.readFile(f)));
    if (c.mode === "webhook") {
      if (paths.length > 1) throw new Error("El envío de varias imágenes requiere la conexión oficial de LinkedIn.");
      const image = images[0];
      if (!c.url) throw new Error("Falta la URL del webhook de LinkedIn");
      const res = await fetch(c.url, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ text, ...(image ? { imageBase64: image.toString("base64"), imageName: path.basename(paths[0]) } : {}) }) });
      if (!res.ok) throw new Error(`El webhook de LinkedIn respondió ${res.status}: ${scrub((await res.text()).slice(0, 240), token)}`);
      return { id: "", mensaje: "Publicación enviada al webhook de LinkedIn" };
    }
    if (!c.author) throw new Error("Falta el URN del autor de LinkedIn (urn:li:person:… o urn:li:organization:…)");
    if (!token) throw new Error("Falta el token de LinkedIn: Tools y MCP → Canales de aviso → Token");
    const headers = linkedinHeaders(token, c.version), base = this.linkedinBase;
    const imageUrns: string[] = [];
    for (const image of images) {
      const init = await fetch(`${base}/rest/images?action=initializeUpload`, { method: "POST", headers, body: JSON.stringify({ initializeUploadRequest: { owner: c.author } }) });
      const ij = await init.json().catch(() => ({})) as { value?: { uploadUrl?: string; image?: string }; message?: string };
      if (!init.ok || !ij.value?.uploadUrl || !ij.value.image?.startsWith("urn:li:image:")) throw new Error(`LinkedIn no aceptó la imagen (${init.status}): ${scrub(ij.message ?? "", token)}`);
      const up = await fetch(ij.value.uploadUrl, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: new Uint8Array(image) });
      if (!up.ok) throw new Error(`LinkedIn rechazó la subida de la imagen (${up.status})`);
      imageUrns.push(ij.value.image);
    }
    const res = await fetch(`${base}/rest/posts`, { method: "POST", headers, body: JSON.stringify(buildLinkedInPost(c.author, text, imageUrns.length > 1 ? imageUrns : imageUrns[0])) });
    if (!res.ok) throw new Error(`LinkedIn respondió ${res.status}: ${scrub((await res.text()).slice(0, 300), token)}`);
    const id = res.headers.get("x-restli-id") ?? "";
    return { id, url: id ? `https://www.linkedin.com/feed/update/${id}/` : undefined, mensaje: `Publicado en LinkedIn${id ? ` (${id})` : ""}` };
  }

  /** «Probar» del canal de LinkedIn: valida el token y el autor SIN publicar. Nunca muestra el token. */
  async linkedinProbar(): Promise<string> {
    let c = this.config.linkedin; const token = await this.ctx.secrets.get(this.key("linkedin"));
    if ((!c || !c.author) && token && c?.mode !== "webhook") {const identity=await identidadLinkedIn(token);await this.save({...this.config,linkedin:{...c,mode:"api",author:identity.author,nombre:identity.nombre}});c=this.config.linkedin;}
    if (!c) throw new Error("LinkedIn no está configurado: guarda primero el URN del autor y el token.");
    if (c.mode === "webhook") return "El canal usa tu webhook: Pradera no puede probarlo sin publicar. Revisa la URL en tu n8n o Make.";
    const r = await probeLinkedIn({ token: token ?? "", author: c.author, version: c.version, base: this.linkedinBase });
    const saved = Number(this.ctx.globalState.get<number>(this.liFecha, 0));
    const vence = c.expiresAt ? new Date(c.expiresAt).toLocaleDateString("es-CL") : saved ? new Date(saved + 60 * 86_400_000).toLocaleDateString("es-CL") : undefined;
    return [`LinkedIn: el token funciona y la versión de la API (${r.version}) está vigente${r.nombre ? ` · cuenta: ${r.nombre}` : ""}.`,
      vence ? `Los tokens duran unos 60 días: el tuyo vencería hacia el ${vence} (estimado desde que lo guardaste; LinkedIn no informa la fecha exacta).` : "LinkedIn no informa cuándo vence el token (suelen durar 60 días): anota la fecha en que lo generaste.",
      ...r.avisos, "No se publicó nada."].join(" ");
  }

  async whatsapp(to: string, message: string): Promise<string> {
    const c = this.config.whatsapp, token = await this.ctx.secrets.get(this.key("whatsapp"));
    if (!c) throw new Error("WhatsApp no está configurado: Tools y MCP → Canales de aviso");
    const req = buildWhatsApp(c, token, to, message);
    const res = await fetch(req.url, req.init);
    const body = await res.text();
    if (!res.ok) throw new Error(`WhatsApp respondió ${res.status}: ${body.slice(0, 240)}`);
    return `WhatsApp enviado a ${req.to}`;
  }

  async email(to: string, subject: string, message: string): Promise<string> {
    const c = this.config.email, pass = await this.ctx.secrets.get(this.key("email"));
    if (!c) throw new Error("El correo de avisos no está configurado: Tools y MCP → Canales de aviso");
    if (!pass) throw new Error("Falta la contraseña del correo de avisos: Tools y MCP → Canales de aviso → Clave");
    const dest = to.split(/[,;\s]+/).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (!dest.length) throw new Error(`Correo de destino inválido: "${to}"`);
    const nodemailer = await import("nodemailer");
    const port = c.port ?? 465;
    const tx = nodemailer.createTransport({ host: c.host, port, secure: port === 465, auth: { user: c.user, pass } });
    await tx.sendMail({ from: c.from || c.user, to: dest.join(", "), subject: subject || "Aviso de Pradera", text: message });
    return `Correo enviado a ${dest.join(", ")}`;
  }
}

/** Solo dígitos, con código de país: "+56 9 1234 5678" → "56912345678". */
export function normalizePhone(to: string): string {
  const d = to.replace(/\D/g, "");
  if (d.length < 8 || d.length > 15) throw new Error(`Número de WhatsApp inválido: "${to}" (usa código de país, p. ej. 56912345678)`);
  return d;
}

/** Arma la petición según el modo. Separado del envío para poder probarlo sin red. */
export function buildWhatsApp(c: NonNullable<ChannelsConfig["whatsapp"]>, token: string | undefined, to: string, message: string): { url: string; to: string; init: { method: "POST"; headers: Record<string, string>; body: string } } {
  const num = normalizePhone(to);
  const text = message.slice(0, 4000);
  if (c.mode === "webhook") {
    if (!c.url) throw new Error("Falta la URL del webhook de WhatsApp");
    return { url: c.url, to: num, init: { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ to: num, message: text }) } };
  }
  if (!c.phoneId) throw new Error("Falta el id del número emisor de WhatsApp");
  if (!token) throw new Error("Falta el token de WhatsApp: Tools y MCP → Canales de aviso → Clave");
  return {
    url: `https://graph.facebook.com/v21.0/${encodeURIComponent(c.phoneId)}/messages`, to: num,
    init: { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ messaging_product: "whatsapp", to: num, type: "text", text: { body: text } }) },
  };
}
