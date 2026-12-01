import * as vscode from "vscode";
import { Notifier } from "./notify";
import * as fs from "node:fs/promises";
import { LINKEDIN_CANAL, SERVICES, SERVICE_IDS, isService, type AccountService, type AccountInfo } from "../services";
import { autorizarYoutube, clienteYoutube } from "./youtube";
import { autorizarTikTok, refrescarTikTok } from "./tiktokOAuth";
import { redesSolicitadas, resumenCuentasRedes } from "../redesSociales";

/**
 * Cuentas reutilizables: credenciales con nombre para un servicio (Telegram, Google, Notion…) que cualquier tarjeta puede usar.
 * Lo no secreto vive en globalState (`accounts`); cada secreto en SecretStorage (`pradera:account:<id>:<campo>`).
 * Los secretos se piden con un cuadro enmascarado del IDE: nunca pasan por el webview ni por las plantillas.
 */
export interface Account { id: string; name: string; service: AccountService; fields: Record<string, string> }
export interface ResolvedAccount { account: Account; secrets: Record<string, string> }
export type TikTokOAuthDependencies = { authorize?: typeof autorizarTikTok; refresh?: typeof refrescarTikTok };

export class Accounts {
  private readonly _onChange = new vscode.EventEmitter<void>();
  readonly onChange = this._onChange.event;
  constructor(private ctx: Pick<vscode.ExtensionContext, "globalState" | "secrets">, private tiktokOAuth: TikTokOAuthDependencies = {}, private canalLinkedIn?: Notifier) {}
  private conectandoYoutube = new Set<string>();
  private conectandoTikTok = new Set<string>();
  private tiktokLocks = new Map<string, Promise<void>>();

  private async conBloqueoTikTok<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.tiktokLocks.get(id) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const tail = previous.catch(() => undefined).then(() => gate);
    this.tiktokLocks.set(id, tail);
    await previous.catch(() => undefined);
    try { return await operation(); }
    finally { release(); if (this.tiktokLocks.get(id) === tail) this.tiktokLocks.delete(id); }
  }

  private get all(): Account[] { return this.ctx.globalState.get<Account[]>("accounts", []); }
  private key(id: string, field: string) { return `pradera:account:${id}:${field}`; }
  private async save(list: Account[]) { await this.ctx.globalState.update("accounts", list); this._onChange.fire(); }

  private readonly perfilesLinkedIn = new Map<string, Notifier>();
  linkedin(ref: string): Notifier {
    if (ref === LINKEDIN_CANAL && this.canalLinkedIn) return this.canalLinkedIn;
    const a = this.all.find(x => x.service === "linkedin" && x.id === ref);
    if (!a) throw new Error("No encuentro la conexión de LinkedIn elegida. Selecciona otra en la tarjeta.");
    let perfil = this.perfilesLinkedIn.get(a.id);
    if (!perfil) {
      perfil = new Notifier(this.ctx, undefined, a.id);
      perfil.onChange(() => this._onChange.fire());
      this.perfilesLinkedIn.set(a.id, perfil);
    }
    return perfil;
  }
  async conectarLinkedIn(id: string) {
    const n = this.linkedin(id);
    const clientId = this.get(id)?.fields.clientId || n.config.linkedin?.clientId || this.canalLinkedIn?.config.linkedin?.clientId;
    if (!clientId) throw new Error("Configura el Client ID de tu app en Tools y MCP → Canales de aviso → LinkedIn.");
    await n.prepararLinkedIn({clientId});
    return n.conectarLinkedIn();
  }
  dispose() { for (const p of this.perfilesLinkedIn.values()) p.dispose(); this.perfilesLinkedIn.clear(); }
  async list(): Promise<AccountInfo[]> {
    const out: AccountInfo[] = [];
    const canal = this.get(LINKEDIN_CANAL);
    for (const a of canal ? [canal, ...this.all] : this.all) {
      if (a.service === "linkedin") {
        const info = await this.linkedin(a.id).info(), li = info.linkedin;
        out.push({ ...a, fields: { ...a.fields, username: li?.nombre || "", userId: li?.author || "" }, ready: info.linkedinReady, secretsSet: {} });
        continue;
      }
      const def = SERVICES[a.service]; if (!def) continue;
      const secretsSet: Record<string, boolean> = {};
      for (const f of def.fields.filter(x => x.secret)) secretsSet[f.key] = !!(await this.ctx.secrets.get(this.key(a.id, f.key)));
      const plain = def.fields.filter(f => !f.secret && !f.optional && !f.auto).every(f => !!a.fields[f.key]);
      const need = def.fields.filter(f => f.secret && !f.optional).every(f => secretsSet[f.key]);
      const conectado = a.service==="youtube" ? secretsSet.refreshToken && !!a.fields.channelId
        : a.service==="instagram"||a.service==="threads" ? !!a.fields.userId
        : a.service==="tiktok" ? secretsSet.token && !!a.fields.username : true;
      out.push({ id: a.id, name: a.name, service: a.service, fields: { ...a.fields }, secretsSet, ready: plain && need && conectado });
    }
    return out;
  }
  get(id: string): Account | undefined {
    const li = this.canalLinkedIn?.config.linkedin;
    if (id === LINKEDIN_CANAL && li) return { id, name: li.nombre || "Canal LinkedIn existente", service: "linkedin", fields: {} };
    return this.all.find(a => a.id === id);
  }
  /** Prepara cuentas locales, sin generar acceso externo ni pedir secretos al agente. */
  async prepararRedes(redes?: readonly string[]) {
    for (const red of redesSolicitadas(redes)) {
      if (red === "linkedin" && this.get(LINKEDIN_CANAL)) continue;
      if (this.all.some(a => a.name.toLowerCase() === "tucanal" && (a.service === red || red === "instagram" && a.service === "meta"))) continue;
      await this.add({ name: "TuCanal", service: red });
    }
    return resumenCuentasRedes(await this.list(), redes);
  }
  async guardarIdentidad(id: string, datos: { id?: string; userId?: string; username?: string; nombre?: string }, expectedToken?: string) {
    if (this.get(id)?.service === "tiktok") return this.conBloqueoTikTok(id, () => this.guardarIdentidadUnlocked(id, datos, expectedToken));
    return this.guardarIdentidadUnlocked(id, datos, expectedToken);
  }
  private async guardarIdentidadUnlocked(id: string, datos: { id?: string; userId?: string; username?: string; nombre?: string }, expectedToken?: string) {
    const a = this.get(id);
    if (!a || !["instagram", "threads", "tiktok"].includes(a.service)) return;
    if (a.service === "tiktok") {
      if (!expectedToken) throw new Error("TikTok solo puede guardar la identidad verificada con el token usado por «Probar».");
      if (await this.ctx.secrets.get(this.key(id, "token")) !== expectedToken) throw new Error("El token de TikTok cambió durante «Probar»; no guardé la identidad antigua.");
    }
    const fields = { ...a.fields, ...(datos.id || datos.userId ? { userId: String(datos.id || datos.userId) } : {}), ...(datos.username || datos.nombre ? { username: String(datos.username || datos.nombre) } : {}) };
    await this.save(this.all.map(x => x.id === id ? { ...x, fields } : x));
  }

  /** Crea una cuenta con sus datos no secretos (los secretos se definen aparte). Valida cada valor. */
  async add(input: { name: string; service: AccountService; fields?: Record<string, string> }): Promise<Account> {
    if (!isService(input.service)) throw new Error("Ese servicio no existe en Pradera.");
    const name = (input.name ?? "").trim().slice(0, 60);
    if (!name) throw new Error("Ponle un nombre a la cuenta (por ejemplo «Bot de avisos»).");
    const list = this.all;
    if (list.some(a => a.name.toLowerCase() === name.toLowerCase() && a.service === input.service)) throw new Error(`Ya tienes una cuenta de ${SERVICES[input.service].label} llamada «${name}».`);
    const def = SERVICES[input.service], fields: Record<string, string> = {};
    for (const f of def.fields.filter(x => !x.secret && !x.auto)) {
      const v = (input.fields?.[f.key] ?? "").trim();
      if (v) { const bad = def.check?.(f.key, v); if (bad) throw new Error(bad); fields[f.key] = v; }
      else if (!f.optional) throw new Error(`Falta «${f.label}».`);
    }
    const slug = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "cuenta";
    let id = `${input.service}-${slug}`, n = 1; while (list.some(a => a.id === id)) id = `${input.service}-${slug}-${++n}`;
    const acc: Account = { id, name, service: input.service, fields };
    await this.save([...list, acc]);
    return acc;
  }
  async remove(id: string) {
    const a = this.get(id); if (!a) return;
    const grupo = this.ctx.globalState.get<import("../gruposCuentas").GrupoCuentas[]>("gruposCuentas", []).find(g => Object.values(g.cuentas ?? {}).includes(id));
    if (grupo) throw new Error("Quita esta cuenta de la marca «" + grupo.nombre + "» antes de eliminarla.");
    if (id === LINKEDIN_CANAL) throw new Error("Este perfil se administra en Canales de aviso → LinkedIn.");
    if (a.service === "linkedin") {
      const perfil = this.linkedin(id);
      await perfil.desconectarLinkedIn();
      await this.ctx.globalState.update(`pradera:account:${id}:channels`, undefined);
      perfil.dispose(); this.perfilesLinkedIn.delete(id);
    }
    if (a.service === "tiktok") return this.conBloqueoTikTok(id, () => this.removeUnlocked(id));
    return this.removeUnlocked(id);
  }
  private async removeUnlocked(id: string) {
    const a = this.get(id); if (!a) return;
    for (const f of SERVICES[a.service].fields.filter(x => x.secret)) await this.ctx.secrets.delete(this.key(id, f.key));
    for (const pid of this.pageIds(a)) await this.ctx.secrets.delete(this.key(id, `page:${pid}`));
    await this.save(this.all.filter(x => x.id !== id));
  }

  /** Guarda un secreto ya conocido (la clave JSON de Google también llena el correo). Valida el formato. */
  async setSecret(id: string, field: string, value: string): Promise<void> {
    if (this.get(id)?.service === "tiktok") return this.conBloqueoTikTok(id, () => this.setSecretUnlocked(id, field, value));
    return this.setSecretUnlocked(id, field, value);
  }
  private async setSecretUnlocked(id: string, field: string, value: string): Promise<void> {
    const a = this.get(id); if (!a) throw new Error("Esa cuenta ya no existe.");
    const f = SERVICES[a.service].fields.find(x => x.key === field && x.secret); if (!f) throw new Error("Ese campo no es un secreto de la cuenta.");
    const v = value.trim(); if (!v) throw new Error("No escribiste nada: la clave anterior se mantiene.");
    const bad = SERVICES[a.service].check?.(field, v); if (bad) throw new Error(bad);
    if (a.service==="youtube" && field==="client") {
      if(this.conectandoYoutube.has(id))throw new Error("Espera a que termine la autorización de YouTube.");
      clienteYoutube(v);
      const anterior=await this.ctx.secrets.get(this.key(id,field));
      if(v!==anterior)await this.ctx.secrets.delete(this.key(id,"refreshToken"));
    }
    await this.ctx.secrets.store(this.key(id, field), v);
    if (a.service === "tiktok" && (field === "token" || field === "clientSecret")) {
      await this.ctx.secrets.delete(this.key(id, "refreshToken"));
      await this.save(this.all.map(x => x.id === id ? { ...x, fields: { ...x.fields, refreshExpiresAt: "", ...(field === "token" ? { tokenExpiresAt: "", userId: "", username: "" } : {}) } } : x));
    }
    else if (a.service === "google" && field === "key") { const email = (JSON.parse(v) as { client_email: string }).client_email; await this.save(this.all.map(x => x.id === id ? { ...x, fields: { ...x.fields, email } } : x)); }
    else this._onChange.fire();
  }
  /** Pide un secreto con el cuadro enmascarado del IDE (o, para la clave de Google, un archivo). Devuelve true si quedó guardado. */
  async askSecret(id: string, field: string): Promise<boolean> {
    const a = this.get(id); if (!a) throw new Error("Esa cuenta ya no existe.");
    const f = SERVICES[a.service].fields.find(x => x.key === field && x.secret && !x.auto); if (!f) throw new Error("Ese campo no se carga manualmente.");
    let value: string | undefined;
    if (f.file) {
      const pick = await vscode.window.showQuickPick([{ label: "Elegir el archivo .json…", v: "file" }, { label: "Pegar el contenido del JSON", v: "paste" }], { placeHolder: "¿Cómo cargas la clave?" });
      if (!pick) return false;
      if (pick.v === "file") {
        const u = (await vscode.window.showOpenDialog({ canSelectMany: false, filters: { "Clave JSON": ["json"] }, openLabel: "Usar esta clave" }))?.[0];
        if (!u) return false;
        const st = await fs.stat(u.fsPath); if (st.size > 20_000) throw new Error("Ese archivo es demasiado grande para ser una credencial JSON.");
        value = await fs.readFile(u.fsPath, "utf8");
      }
    }
    value ??= await vscode.window.showInputBox({ prompt: `${f.label} de «${a.name}» (se guarda cifrada en el IDE)`, password: true, ignoreFocusOut: true });
    if (!value) return false;
    await this.setSecret(id, field, value);
    return true;
  }

  async conectarYoutube(id: string): Promise<string> {
    if(this.conectandoYoutube.has(id))throw new Error("Ya se está autorizando esta cuenta de YouTube.");
    this.conectandoYoutube.add(id);
    try{
      const {secrets}=await this.resolve(id,"youtube");
      const r=await autorizarYoutube(secrets.client,url=>vscode.env.openExternal(vscode.Uri.parse(url)));
      const a=this.get(id);
      if(!a||a.service!=="youtube")throw new Error("La cuenta de YouTube se quitó mientras se autorizaba.");
      await this.ctx.secrets.store(this.key(id,"refreshToken"),r.refreshToken);
      await this.save(this.all.map(x=>x.id===id?{...x,fields:{...x.fields,channelId:r.id,channelName:r.nombre}}:x));
      return r.nombre;
    } finally { this.conectandoYoutube.delete(id); }
  }

  async conectarTikTok(id: string): Promise<string> {
    if (this.conectandoTikTok.has(id)) throw new Error("Ya se está autorizando esta cuenta de TikTok.");
    this.conectandoTikTok.add(id);
    try {
      const snapshot = await this.conBloqueoTikTok(id, async () => {
        const a = this.get(id);
        if (!a || a.service !== "tiktok") throw new Error("Esa cuenta de TikTok ya no existe.");
        const [clientSecret, token, refresh] = await Promise.all([
          this.ctx.secrets.get(this.key(id, "clientSecret")), this.ctx.secrets.get(this.key(id, "token")), this.ctx.secrets.get(this.key(id, "refreshToken")),
        ]);
        const clientKey = a.fields.clientKey ?? "";
        if (!clientKey || !clientSecret) throw new Error("Completa el client key y client secret de TikTok en Tools y MCP → Cuentas.");
        return { clientKey, clientSecret, token, refresh };
      });
      const { clientKey, clientSecret, token: tokenAntes, refresh: refreshAntes } = snapshot;
      const authorize = this.tiktokOAuth.authorize ?? autorizarTikTok;
      const r = await authorize(clientKey, clientSecret, url => vscode.env.openExternal(vscode.Uri.parse(url)));
      return this.conBloqueoTikTok(id, async () => {
        const actual = this.get(id);
        const [clientSecretActual, tokenActual, refreshActual] = await Promise.all([
          this.ctx.secrets.get(this.key(id, "clientSecret")), this.ctx.secrets.get(this.key(id, "token")), this.ctx.secrets.get(this.key(id, "refreshToken")),
        ]);
        if (!actual || actual.service !== "tiktok") throw new Error("La cuenta de TikTok se quitó mientras se autorizaba.");
        if (actual.fields.clientKey !== clientKey || clientSecretActual !== clientSecret || tokenActual !== tokenAntes || refreshActual !== refreshAntes) {
          throw new Error("Las credenciales o el token de TikTok cambiaron durante la autorización. Vuelve a conectar.");
        }
        await this.ctx.secrets.store(this.key(id, "token"), r.accessToken);
        await this.ctx.secrets.store(this.key(id, "refreshToken"), r.refreshToken);
        await this.save(this.all.map(x => x.id === id ? { ...x, fields: { ...x.fields, userId: r.openId, username: r.username, displayName: r.displayName, tokenExpiresAt: String(r.expiresAt), refreshExpiresAt: String(r.refreshExpiresAt) } } : x));
        return r.displayName;
      });
    } finally { this.conectandoTikTok.delete(id); }
  }

  async guardarTikTokClientKey(id: string, value: string): Promise<void> {
    return this.conBloqueoTikTok(id, async () => {
      const a = this.get(id), clientKey = String(value ?? "").trim();
      if (!a || a.service !== "tiktok") throw new Error("Esa cuenta de TikTok ya no existe.");
      if (!clientKey || clientKey.length > 256 || /\s/.test(clientKey)) throw new Error("El client key de TikTok debe ser un valor no vacío, sin espacios y de hasta 256 caracteres.");
      if (clientKey === a.fields.clientKey) return;
      await this.ctx.secrets.delete(this.key(id, "token"));
      await this.ctx.secrets.delete(this.key(id, "refreshToken"));
      await this.save(this.all.map(x => x.id === id ? { ...x, fields: { ...x.fields, clientKey, userId: "", username: "", tokenExpiresAt: "", refreshExpiresAt: "" } } : x));
    });
  }

  /** Busca la cuenta por id o por nombre; vacío = la única cuenta de ese servicio. Entrega sus secretos (solo para el motor). */
  async resolve(ref: string | undefined, service: AccountService): Promise<ResolvedAccount> {
    const label = SERVICES[service].label, mine = this.all.filter(a => a.service === service), r = (ref ?? "").trim();
    let a: Account | undefined;
    if (r) a = mine.find(x => x.id === r) ?? mine.find(x => x.name.toLowerCase() === r.toLowerCase());
    else if (mine.length === 1) a = mine[0];
    if (!a) {
      if (r) throw new Error(`No encuentro la cuenta «${r}» de ${label}. Revisa Tools y MCP → Cuentas o elige otra en la tarjeta.`);
      throw new Error(mine.length ? `Hay varias cuentas de ${label} (${mine.map(x => x.name).join(", ")}): elige cuál usa esta tarjeta.` : `No tienes ninguna cuenta de ${label}. Créala en Tools y MCP → Cuentas.`);
    }
    const secrets: Record<string, string> = {};
    for (const f of SERVICES[a.service].fields.filter(x => x.secret)) {
      const v = await this.ctx.secrets.get(this.key(a.id, f.key));
      if (!v && f.optional) continue;
      if (!v) throw new Error(`A la cuenta «${a.name}» le falta «${f.label}»: defínela en Tools y MCP → Cuentas.`);
      secrets[f.key] = v;
    }
    if (service === "tiktok") {
      const expiry = Number(a.fields.tokenExpiresAt || 0), refresh = secrets.refreshToken;
      if (secrets.token && expiry > 0 && expiry <= Date.now() + 60_000) {
        const refreshExpiry = Number(a.fields.refreshExpiresAt || 0);
        if (!refresh || refreshExpiry > 0 && refreshExpiry <= Date.now()) throw new Error("La autorización de TikTok venció. Pulsa «Conectar TikTok» para autorizar de nuevo.");
        const refreshTikTok = this.tiktokOAuth.refresh ?? refrescarTikTok;
        const renewed = await refreshTikTok(a.fields.clientKey, secrets.clientSecret ?? "", refresh);
        const refreshed = await this.conBloqueoTikTok(a.id, async () => {
          const actual = this.get(a!.id);
          const [clientSecretActual, tokenActual, refreshActual] = await Promise.all([
            this.ctx.secrets.get(this.key(a!.id, "clientSecret")), this.ctx.secrets.get(this.key(a!.id, "token")), this.ctx.secrets.get(this.key(a!.id, "refreshToken")),
          ]);
          if (!actual || actual.service !== "tiktok") throw new Error("La cuenta de TikTok se quitó mientras renovábamos el acceso. Vuelve a conectar.");
          if (actual.fields.clientKey !== a!.fields.clientKey || actual.fields.userId !== a!.fields.userId
            || clientSecretActual !== secrets.clientSecret || tokenActual !== secrets.token || refreshActual !== refresh) {
            throw new Error("La cuenta o los tokens de TikTok cambiaron durante la renovación. Vuelve a resolver la cuenta antes de continuar.");
          }
          if (actual.fields.userId && renewed.openId !== actual.fields.userId) throw new Error("TikTok renovó el acceso para otra identidad. Vuelve a conectar la cuenta antes de continuar.");
          await this.ctx.secrets.store(this.key(a!.id, "token"), renewed.accessToken);
          await this.ctx.secrets.store(this.key(a!.id, "refreshToken"), renewed.refreshToken);
          await this.save(this.all.map(x => x.id === a!.id ? { ...x, fields: { ...x.fields, tokenExpiresAt: String(renewed.expiresAt), refreshExpiresAt: String(renewed.refreshExpiresAt) } } : x));
          return { account: this.get(a!.id)!, token: renewed.accessToken };
        });
        a = refreshed.account;
        secrets.token = refreshed.token;
      }
      if (!secrets.token) throw new Error(`A la cuenta «${a.name}» le falta un token de TikTok: usa «Conectar TikTok» o guárdalo manualmente.`);
      delete secrets.clientSecret; delete secrets.refreshToken;
    }
    for (const pid of this.pageIds(a)) { const t = await this.ctx.secrets.get(this.key(a.id, `page:${pid}`)); if (t) secrets[`page:${pid}`] = t; }   // Meta: token de cada página (derivado del de usuario)
    return { account: a, secrets };
  }
  /** Meta: ids de las páginas encontradas al probar la cuenta (dato no secreto; su token vive en SecretStorage como `page:<id>`). */
  private pageIds(a: Account): string[] { if (a.service !== "meta") return []; try { const l = JSON.parse(a.fields.paginas || "[]") as Array<{ id?: string }>; return l.map(x => String(x?.id ?? "")).filter(Boolean); } catch { return []; } }
  /** Meta: guarda tras «Probar» la lista de páginas (visible), el token de cada página (cifrado) y, si se canjeó, el token largo. */
  async saveMeta(id: string, o: { fields?: Record<string, string>; pageTokens?: Record<string, string>; token?: string }): Promise<void> {
    const a = this.get(id); if (!a || a.service !== "meta") return;
    if (o.pageTokens) { for (const old of this.pageIds(a)) if (!(old in o.pageTokens)) await this.ctx.secrets.delete(this.key(id, `page:${old}`)); for (const [pid, t] of Object.entries(o.pageTokens)) await this.ctx.secrets.store(this.key(id, `page:${pid}`), t); }
    if (o.token) await this.ctx.secrets.store(this.key(id, "token"), o.token);
    if (o.fields) await this.save(this.all.map(x => x.id === id ? { ...x, fields: { ...x.fields, ...o.fields } } : x)); else this._onChange.fire();
  }

  /** Valores que el historial debe ocultar cuando se usa esta cuenta (incluye lo derivado: private_key, partes del token). */
  async secretsOf(ref: string | undefined, service: AccountService): Promise<string[]> {
    try {
      const { secrets } = await this.resolve(ref, service);
      const out = new Set<string>();
      for (const v of Object.values(secrets)) {
        out.add(v);
        if (service === "google") { try { const j = JSON.parse(v) as { private_key?: string; private_key_id?: string }; for (const x of [j.private_key, j.private_key_id, j.private_key?.replace(/\\n/g, "\n").replace(/-----[A-Z ]+-----|\s/g, "")]) if (x) out.add(x); } catch { /* ya validada al guardar */ } }
        if (service==="youtube" && v===secrets.client) {try{out.add(clienteYoutube(v).client_secret);}catch{/* formato validado al guardar */}}
        if (service === "slack" || service === "discord") { try { const p = new URL(v).pathname.split("/").filter(Boolean); if (p.length) out.add(p[p.length - 1]); } catch { /* URL ya validada */ } }
        if (service === "telegram") { const t = v.split(":")[1]; if (t) out.add(t); }
      }
      return [...out];
    } catch { return []; }
  }
  /** Todos los secretos de todas las cuentas (para ocultarlos en lo que se muestre del flujo completo). */
  async allSecrets(): Promise<string[]> {
    const out: string[] = [];
    for (const s of SERVICE_IDS) for (const a of this.all.filter(x => x.service === s)) out.push(...await this.secretsOf(a.id, s));
    return out;
  }
}
