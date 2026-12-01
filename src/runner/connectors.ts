import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { ConnStep } from "../types";
import { SERVICES, opService, isSlackWebhook, isDiscordWebhook, notionId, githubRepo, NOTION_VERSION_DEFAULT, type AccountService } from "../services";
import type { Account, ResolvedAccount } from "./accounts";
import { call, body, httpError, ConnError, scrub, clip, str, num, asObject, truthyVal, type Body } from "./http";
import { asRows, asList, parseNumber } from "./modules";
import { googleCtx, googleTest, sheetsRead, sheetsAppend, sheetsUpdate, driveList, driveDownload, driveUpload } from "./google";
import { youtubeApi } from "./youtube";
import { redesVideoApi } from "./redesVideo";
import { verificarVideoRemoto } from "./verificarVideoRemoto";
import { s3Ctx, s3Upload, s3Download, s3List, s3Test, s3Delete } from "./s3";
import { conVideoTemporal } from "./videoTemporal";
import { probarCuenta as probarOpenverse } from "./openverse";
import { runMeta, probarMeta, s3Presign, type MetaStore } from "./meta";

/**
 * Conectores a servicios externos. Cada tarjeta lleva `op` = "<servicio>.<acción>" y una `account` (ver accounts.ts).
 * Sin SDK de nadie: solo fetch y node:crypto. Todo lo que sale se arma aquí y se prueba contra un doble de fetch (test/conectores.ts).
 */
export interface ConnEnv {
  accounts: { resolve(ref: string | undefined, service: AccountService): Promise<ResolvedAccount> };
  expand(p: string): string;
  log(s: string): void;
  cancelled?(): boolean;
}
type P = Record<string, unknown>;

export async function runConn(s: ConnStep, env: ConnEnv): Promise<unknown> {
  const op = String(s.op ?? ""), svc = opService(op);
  if (!svc || !op.includes(".")) throw new ConnError(`La acción «${op}» no existe en los conectores de Pradera.`);
  const { account, secrets } = await env.accounts.resolve(str(s.account), svc), p = s as unknown as P;
  switch (op) {
    case "telegram.send": return telegramSend(account, secrets, p);
    case "telegram.file": return telegramFile(account, secrets, p, env);
    case "slack.send": return slackSend(account, secrets, p);
    case "discord.send": return discordSend(account, secrets, p);
    case "sheets.read": return sheetsRead(googleCtx(account, secrets), p);
    case "sheets.append": return sheetsAppend(googleCtx(account, secrets), p, asRows);
    case "sheets.update": return sheetsUpdate(googleCtx(account, secrets), p);
    case "drive.list": return driveList(googleCtx(account, secrets), p);
    case "drive.download": return driveDownload(googleCtx(account, secrets), p, env.expand);
    case "drive.upload": return driveUpload(googleCtx(account, secrets), p, env.expand);
    case "notion.read": return notionRead(account, secrets, p);
    case "notion.create": return notionCreate(account, secrets, p);
    case "github.issues": return githubIssues(account, secrets, p);
    case "github.create": return githubCreate(account, secrets, p);
    case "github.comment": return githubComment(account, secrets, p);
    case "s3.upload": return s3Upload(s3Ctx(account, secrets), p, env.expand);
    case "s3.download": return s3Download(s3Ctx(account, secrets), p, env.expand);
    case "s3.list": return s3List(s3Ctx(account, secrets), p);
  }
  if (svc === "meta") return runMeta(op, account, secrets, p, { expand: env.expand, log: env.log, accounts: env.accounts });
  if (svc === "youtube") {
    const esperado = p.canalRevisado ?? (p.cuentaRevision as {canal?:string}|undefined)?.canal;
    if(esperado && esperado!==account.fields.channelId)throw new Error("Cambió el canal de YouTube desde la revisión.");
    return youtubeApi(op,{client:secrets.client,refreshToken:secrets.refreshToken},account.fields.channelId,p,env.expand,fetch,{maxAttempts:60,pollIntervalMs:5000,maxWaitMs:300000,shouldStop:env.cancelled});
  }
  if (svc === "instagram" || svc === "threads" || svc === "tiktok") {
    const accion=op === "instagram.publicar_directo" ? "publicar" : op.split(".")[1];
    if(accion!=="cuenta"&&accion!=="publicar"&&accion!=="estado")throw new ConnError(`Acción de ${svc} desconocida.`);
    const revisada=p.cuentaRevision as {userId?:string;username?:string}|undefined;
    const campo=svc==="tiktok"?"username":"userId";
    if(accion==="publicar"&&!account.fields[campo])throw new ConnError("Primero pulsa Probar en la cuenta para identificar quién publicará.");
    if(revisada?.[campo]&&revisada[campo]!==account.fields[campo])throw new ConnError("Cambió la identidad de la cuenta desde la revisión. Revisa de nuevo el destinatario antes de publicar.");
    if(svc==="tiktok"&&revisada?.userId&&revisada.userId!==account.fields.userId)throw new ConnError("Cambió la identidad estable de TikTok desde la revisión. Revisa de nuevo el destinatario antes de publicar.");
    let pedido = p;
    if (accion === "publicar" && svc !== "tiktok" && !p.publicacion && !p.creationId && !p.containerId && !p.continuacion) {
      if (!str(p.video).trim()) throw new ConnError("Falta el MP4 local aprobado.");
      if (env.cancelled?.()) throw new ConnError("Publicación detenida antes de subir el video.");
      const archivo = env.expand(str(p.video));
      let url = str(p.videoUrl).trim();
      if (!url) {
        const almacen = str(p.s3).trim();
        if (!almacen) throw new ConnError("Selecciona una cuenta S3/R2 en la marca o en la tarjeta, o indica la URL HTTPS del MP4.");
        const cuenta = await env.accounts.resolve(almacen, "s3"), cx = s3Ctx(cuenta.account, cuenta.secrets);
        if (!cx.endpoint.startsWith("https://")) throw new ConnError("El almacenamiento de medios debe tener un endpoint HTTPS accesible desde Meta.");
        // El MP4 queda una hora con dirección firmada y se borra al publicar; si la red sigue procesando se conserva para la continuación.
        return conVideoTemporal(archivo, { subir: async (local, clave) => { await s3Upload(cx, { path: local, key: clave }, x => x); }, firmar: (clave, seg) => s3Presign(cx, clave, seg), borrar: clave => s3Delete(cx, clave) }, async temporal => {
          await verificarVideoRemoto(temporal, archivo);
          if (env.cancelled?.()) throw new ConnError("Publicación detenida antes de contactar la red.");
          return redesVideoApi(svc, accion, account.fields, { token: secrets.token }, { ...p, videoUrl: temporal }, { expand: env.expand, log: env.log, pollAttempts: 60, pollIntervalMs: 5000, shouldStop: env.cancelled });
        }, { log: env.log });
      }
      await verificarVideoRemoto(url, archivo);
      pedido = { ...p, videoUrl: url };
    }
    if(env.cancelled?.())throw new ConnError("Publicación detenida antes de contactar la red.");
    return redesVideoApi(svc, accion, account.fields, {token:secrets.token}, pedido, {expand:env.expand,log:env.log,pollAttempts:60,pollIntervalMs:5000,shouldStop:env.cancelled});
  }
  throw new ConnError(`La acción «${op}» no existe en los conectores de Pradera.`);
}

/** Verificación inocua de una cuenta (no escribe ni envía nada). Devuelve un texto para la persona. */
export async function testAccount(account: Account, secrets: Record<string, string>, store?: MetaStore & { guardarIdentidad?(datos: {id?:string;userId?:string;username?:string;nombre?:string}):Promise<void> }): Promise<string> {
  const sec = Object.values(secrets);
  switch (account.service) {
    case "linkedin": throw new Error("Prueba el perfil de LinkedIn desde su conexión.");
    case "higgsfield": return "Llave guardada cifrada (id y secreto). Higgsfield cobra por uso y no tiene una consulta gratuita para probarla: se valida al generar el primer clip. Si la rechaza, la tarjeta avisa y la plantilla sigue con su motor de siempre.";
    case "openverse": return probarOpenverse({ clientId: secrets.clientId, clientSecret: secrets.clientSecret });
    case "cifrado": return "La clave está guardada cifrada en el IDE (no se muestra). Pradera la usa solo al cifrar, descifrar o firmar; no hay nada que probar contra un servicio.";
    case "telegram": { const me = await tgCall(account, secrets, "getMe", undefined, 20_000) as { username?: string; first_name?: string }; return `Conectada: el bot es @${me.username ?? "?"} (${me.first_name ?? ""}). Para que te escriba, abre el bot en Telegram y pulsa Iniciar.`; }
    case "slack": {
      if (!isSlackWebhook(secrets.webhook)) throw new ConnError("Esa URL no es de un webhook entrante de Slack.");
      const res = await call("Slack", secrets.webhook, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }, sec), b = await body(res);
      if (res.status === 400 && /no_text|invalid_payload/.test(b.text)) return "El webhook existe y Slack lo reconoce (no se envió ningún mensaje).";
      if (res.status === 404 || /no_service|no_team|invalid_token/.test(b.text)) throw new ConnError("Slack no reconoce ese webhook: puede estar revocado. Crea otro en tu app de Slack.");
      throw httpError("Slack", account.name, res.status, b, sec);
    }
    case "discord": {
      if (!isDiscordWebhook(secrets.webhook)) throw new ConnError("Esa URL no es de un webhook de Discord.");
      const res = await call("Discord", secrets.webhook, { method: "GET" }, sec), b = await body(res);
      if (!res.ok) throw httpError("Discord", account.name, res.status, b, sec, { 404: "Discord no reconoce ese webhook: lo borraron o la URL está cortada. Crea otro en los ajustes del canal." });
      return `Conectada: webhook «${b.json?.name ?? "sin nombre"}». No se envió ningún mensaje.`;
    }
    case "google": return googleTest(googleCtx(account, secrets));
    case "youtube": {
      const r=await youtubeApi("youtube.canal",{client:secrets.client,refreshToken:secrets.refreshToken},account.fields.channelId,{},p=>p) as {nombre:string;id:string};
      return `Canal de YouTube autorizado: ${r.nombre} (${r.id}).`;
    }
    case "notion": { const r = await notionFetch(account, secrets, "GET", "/users/me") as { name?: string; bot?: { workspace_name?: string } }; return `Conectada: integración «${r.name ?? "sin nombre"}»${r.bot?.workspace_name ? ` en el espacio «${r.bot.workspace_name}»` : ""}. Recuerda agregarla a cada base con «⋯ → Conexiones».`; }
    case "github": { const r = await ghFetch(account, secrets, "GET", "/user") as { login?: string }; return `Conectada como ${r.login ?? "?"}.`; }
    case "s3": return s3Test(s3Ctx(account, secrets));
    case "meta": return probarMeta(account, secrets, store);
    case "instagram": case "threads": case "tiktok": {
      const r=await redesVideoApi(account.service,"cuenta",account.fields,{token:secrets.token},{}, {expand:p=>p}) as {id?:string;userId?:string;username?:string;nombre?:string};
      await store?.guardarIdentidad?.(r);
      return `Conectada: ${SERVICES[account.service].label} · ${r.username||r.nombre||r.userId||r.id||account.name}. No se publicó contenido.`;
    }
  }
}

// ================================================================ Telegram
const TG = "https://api.telegram.org";
export async function tgCall(a: Account, secrets: Record<string, string>, method: string, payload?: object | FormData, timeoutMs = 30_000): Promise<unknown> {
  const sec = [secrets.token, secrets.token.split(":")[1] ?? ""], form = payload instanceof FormData;
  const res = await call("Telegram", `${TG}/bot${secrets.token}/${method}`, { method: "POST", headers: payload && !form ? { "content-type": "application/json" } : undefined, body: payload ? (form ? payload : JSON.stringify(payload)) : undefined }, sec, timeoutMs);
  const b = await body(res);
  if (res.ok && b.json?.ok) return b.json.result;
  throw tgError(a, res.status || Number(b.json?.error_code), b, sec);
}
function tgError(a: Account, status: number, b: Body, sec: string[]) {
  const d = String(b.json?.description ?? ""), hints: Partial<Record<number, string>> = {};
  hints[401] = hints[404] = `Telegram no reconoce el token de la cuenta «${a.name}». Revisa la cuenta en Tools y MCP → Cuentas y vuelve a pegar el token que te dio @BotFather.`;
  if (status === 400 && /chat not found/i.test(d)) hints[400] = "Telegram no encuentra ese chat. Revisa el id (los grupos llevan un número negativo) y que el bot esté en ese chat; si es una persona, debe haberle escrito antes al bot (botón Iniciar).";
  else if (status === 400 && /message is too long/i.test(d)) hints[400] = "El mensaje es demasiado largo para Telegram (máximo 4096 caracteres).";
  else if (status === 400 && /can't parse entities/i.test(d)) hints[400] = `El formato del mensaje no es válido para Telegram (${clip(d, 100)}). Prueba sin «modo de formato» o revisa los símbolos especiales.`;
  if (status === 403) hints[403] = "El bot no puede escribir en ese chat: lo bloquearon, lo sacaron del grupo, o la persona aún no le ha escrito.";
  if (status === 409) hints[409] = "Telegram dice que otro programa ya está leyendo los mensajes de este bot (o tiene un webhook activo). Un bot solo puede tener un lector a la vez.";
  if (status === 429) hints[429] = `Telegram pide ir más despacio${b.json?.parameters?.retry_after ? ` (espera ${b.json.parameters.retry_after} s)` : ""}.`;
  return httpError("Telegram", a.name, status, b, sec, hints);
}
const chatOf = (v: unknown) => { const c = str(v).trim(); if (!c) throw new ConnError("Falta el chat de Telegram (su número, o @canal)."); if (!/^-?\d+$/.test(c) && !/^@\w{4,}$/.test(c)) throw new ConnError(`El chat «${clip(c, 30)}» no sirve: usa el número del chat (por ejemplo 123456789, o -1001234567 para un grupo) o @nombre-del-canal.`); return c; };
const FORMATS = new Set(["HTML", "MarkdownV2"]);
async function telegramSend(a: Account, secrets: Record<string, string>, p: P) {
  const chat = chatOf(p.chat), text = str(p.text); if (!text.trim()) throw new ConnError("El mensaje de Telegram está vacío.");
  const mode = str(p.format).trim(), payload: Record<string, unknown> = { chat_id: chat, text: text.slice(0, 4096) };
  if (mode) { if (!FORMATS.has(mode)) throw new ConnError(`Modo de formato desconocido «${mode}» (usa HTML o MarkdownV2, o déjalo vacío).`); payload.parse_mode = mode; }
  if (truthyVal(p.silent)) payload.disable_notification = true;
  const r = await tgCall(a, secrets, "sendMessage", payload) as { message_id?: number; chat?: { id?: number } };
  return { ok: true, messageId: r.message_id, chatId: r.chat?.id ?? chat };
}
async function telegramFile(a: Account, secrets: Record<string, string>, p: P, env: ConnEnv) {
  const chat = chatOf(p.chat), file = str(p.path).trim(); if (!file) throw new ConnError("Falta el archivo a enviar por Telegram.");
  const src = env.expand(file), st = await fs.stat(src).catch(() => null);
  if (!st?.isFile()) throw new ConnError(`No encuentro el archivo a enviar: ${src}`);
  const ext = path.extname(src).toLowerCase(), photoOk = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) && st.size <= 10 * 1024 * 1024;
  const as = str(p.as).trim() || "auto", kind = as === "photo" ? "photo" : as === "document" ? "document" : photoOk ? "photo" : "document";
  if (st.size > 50 * 1024 * 1024) throw new ConnError("Telegram no deja enviar archivos de más de 50 MB con un bot.");
  if (kind === "photo" && st.size > 10 * 1024 * 1024) throw new ConnError("Como foto Telegram acepta hasta 10 MB: envíala como documento.");
  const form = new FormData();
  form.append("chat_id", chat);
  const cap = str(p.caption); if (cap) form.append("caption", cap.slice(0, 1024));
  form.append(kind, new Blob([new Uint8Array(await fs.readFile(src))]), path.basename(src));
  const r = await tgCall(a, secrets, kind === "photo" ? "sendPhoto" : "sendDocument", form, 120_000) as { message_id?: number; chat?: { id?: number } };
  return { ok: true, messageId: r.message_id, chatId: r.chat?.id ?? chat, archivo: path.basename(src), enviado_como: kind };
}
/** Mensajes nuevos del bot (sondeo largo). `timeout` en segundos: 0 = responde al tiro. */
export async function tgGetUpdates(a: Account, secrets: Record<string, string>, offset: number | undefined, timeout: number): Promise<Array<{ update_id: number; message?: TgMessage }>> {
  const r = await tgCall(a, secrets, "getUpdates", { ...(offset !== undefined ? { offset } : {}), timeout, limit: 100, allowed_updates: ["message"] }, (timeout + 15) * 1000);
  return Array.isArray(r) ? r as Array<{ update_id: number; message?: TgMessage }> : [];
}
export interface TgMessage { message_id: number; date?: number; text?: string; caption?: string; chat: { id: number; type?: string; title?: string; username?: string; first_name?: string }; from?: { id?: number; first_name?: string; last_name?: string; username?: string; is_bot?: boolean };
  document?: { file_id: string; file_name?: string }; photo?: Array<{ file_id: string }> }
/** Lo que queda en {{trigger.message.*}}. */
export function telegramPayload(m: TgMessage): Record<string, unknown> {
  const text = m.text ?? m.caption ?? "", cmd = text.match(/^\/(\w+)(?:@\w+)?(?:\s+([\s\S]*))?$/);
  const from = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ") || m.from?.username || "";
  return { text, chatId: String(m.chat.id), chatTitle: m.chat.title ?? ([m.chat.first_name].filter(Boolean).join(" ") || m.chat.username || ""), chatType: m.chat.type ?? "", from, username: m.from?.username ?? "", fromId: m.from?.id === undefined ? "" : String(m.from.id),
    messageId: m.message_id, date: m.date ? new Date(m.date * 1000).toISOString() : "", command: cmd ? "/" + cmd[1] : "", args: cmd ? (cmd[2] ?? "").trim() : "",
    fileId: m.document?.file_id ?? m.photo?.[m.photo.length - 1]?.file_id ?? "", fileName: m.document?.file_name ?? "" };
}
/** Lista de chats permitidos: ids (123456789, -1001234567) o @usuarios, separados por coma, punto y coma, espacio o salto de línea. */
export function telegramChatList(...parts: Array<string | undefined>): string[] { return parts.flatMap(p => String(p ?? "").split(/[\s,;]+/)).map(x => x.trim()).filter(Boolean); }
/** ¿Es una entrada válida de la lista de chats? (id numérico o @usuario de 5 a 32 caracteres) */
export const telegramChatOk = (x: string) => /^-?\d{1,20}$/.test(x) || /^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(x);
/**
 * ¿Este mensaje pasa el filtro del disparador?
 * chat: UNA entrada o una lista (ver telegramChatList) de ids o @usuarios permitidos; vacío = de cualquiera ·
 * prefix: «/ayuda» o una palabra con que debe empezar (vacío = cualquiera).
 */
export function telegramMatches(m: TgMessage, chat: string, prefix: string): boolean {
  if (m.from?.is_bot) return false;
  const allowed = telegramChatList(chat);
  if (allowed.length && !allowed.some(c => String(m.chat.id) === c || (c.startsWith("@") && m.chat.username?.toLowerCase() === c.slice(1).toLowerCase()))) return false;
  const px = prefix.trim().toLowerCase(), text = (m.text ?? m.caption ?? "").trim().toLowerCase();
  if (!px) return true;
  if (px.startsWith("/")) return text === px || text.startsWith(px + " ") || text.startsWith(px + "@") || text.startsWith(px + "\n");
  return text.startsWith(px);
}

// ================================================================ Slack y Discord (webhook entrante)
async function slackSend(a: Account, secrets: Record<string, string>, p: P) {
  const url = secrets.webhook; if (!isSlackWebhook(url)) throw new ConnError(`La URL de la cuenta «${a.name}» no es un webhook entrante de Slack (debe ser https://hooks.slack.com/services/…).`);
  const text = str(p.text), title = str(p.heading).trim();
  const payload: Record<string, unknown> = { text: text.slice(0, 3000) || title };
  if (p.blocks !== undefined && p.blocks !== "") { const bl = typeof p.blocks === "string" ? (() => { try { return JSON.parse(p.blocks as string); } catch { return null; } })() : p.blocks; if (!Array.isArray(bl)) throw new ConnError("«Bloques» debe ser una lista JSON de bloques de Slack."); payload.blocks = bl; }
  else if (title) payload.blocks = [{ type: "header", text: { type: "plain_text", text: title.slice(0, 150) } }, ...(text.trim() ? [{ type: "section", text: { type: "mrkdwn", text: text.slice(0, 3000) } }] : [])];
  if (!str(payload.text).trim() && !payload.blocks) throw new ConnError("El mensaje de Slack está vacío.");
  const res = await call("Slack", url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }, [url]), b = await body(res);
  if (!res.ok) throw httpError("Slack", a.name, res.status, b, [url], { 404: `Slack no reconoce el webhook de la cuenta «${a.name}»: puede estar revocado. Crea otro en tu app de Slack.`, 400: `Slack no aceptó el mensaje (${clip(b.text, 80)}).` });
  return { ok: true };
}
const colorInt = (v: unknown): number | undefined => { const t = str(v).trim().replace(/^#/, ""); return /^[0-9a-f]{6}$/i.test(t) ? parseInt(t, 16) : undefined; };
async function discordSend(a: Account, secrets: Record<string, string>, p: P) {
  const url = secrets.webhook; if (!isDiscordWebhook(url)) throw new ConnError(`La URL de la cuenta «${a.name}» no es un webhook de Discord (debe ser https://discord.com/api/webhooks/…).`);
  const content = str(p.content), title = str(p.embedTitle).trim(), desc = str(p.embedText).trim();
  const payload: Record<string, unknown> = { content: content.slice(0, 2000) };
  const user = str(p.username).trim(); if (user) payload.username = user.slice(0, 80);
  if (title || desc) { const e: Record<string, unknown> = {}; if (title) e.title = title.slice(0, 256); if (desc) e.description = desc.slice(0, 4096); const c = colorInt(p.color); if (c !== undefined) e.color = c; const l = str(p.link).trim(); if (/^https?:\/\//.test(l)) e.url = l; payload.embeds = [e]; }
  if (!content.trim() && !payload.embeds) throw new ConnError("El mensaje de Discord está vacío.");
  const u = new URL(url); u.searchParams.set("wait", "true");
  const res = await call("Discord", u.toString(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }, [url]), b = await body(res);
  if (!res.ok) throw httpError("Discord", a.name, res.status, b, [url], { 404: `Discord no reconoce el webhook de la cuenta «${a.name}»: lo borraron o la URL está cortada. Crea otro en los ajustes del canal.` });
  return { ok: true, id: b.json?.id ?? "" };
}

// ================================================================ Notion
const NOTION = "https://api.notion.com/v1";
const nVersion = (a: Account) => a.fields.version || NOTION_VERSION_DEFAULT;
const nDataSource = (a: Account) => nVersion(a) >= "2025-09-03";
async function notionFetch(a: Account, secrets: Record<string, string>, method: string, url: string, payload?: unknown): Promise<any> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const sec = [secrets.token];
  const res = await call("Notion", NOTION + url, { method, headers: { authorization: `Bearer ${secrets.token}`, "notion-version": nVersion(a), ...(payload !== undefined ? { "content-type": "application/json" } : {}) }, body: payload !== undefined ? JSON.stringify(payload) : undefined }, sec), b = await body(res);
  if (res.ok) return b.json ?? {};
  throw httpError("Notion", a.name, res.status, b, sec, { 404: `Notion no encuentra esa base. Revisa el id y que la integración «${a.name}» esté conectada a ella (en la base: «⋯ → Conexiones»).`, 401: `Notion no aceptó el token de la cuenta «${a.name}» (401). Revisa la cuenta en Tools y MCP → Cuentas.` });
}
const plain = (rt: unknown): string => (Array.isArray(rt) ? rt.map((x: { plain_text?: string }) => x.plain_text ?? "").join("") : "");
/** Una propiedad de Notion como dato simple (texto, número, lista separada por comas…). */
export function notionValue(p: any): unknown {   // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!p) return "";
  switch (p.type) {
    case "title": case "rich_text": return plain(p[p.type]);
    case "number": return p.number ?? "";
    case "select": case "status": return p[p.type]?.name ?? "";
    case "multi_select": return (p.multi_select ?? []).map((x: { name: string }) => x.name).join(", ");
    case "date": return p.date ? (p.date.end ? `${p.date.start} → ${p.date.end}` : p.date.start) : "";
    case "checkbox": return !!p.checkbox;
    case "url": case "email": case "phone_number": return p[p.type] ?? "";
    case "people": return (p.people ?? []).map((x: { name?: string; id: string }) => x.name ?? x.id).join(", ");
    case "relation": return (p.relation ?? []).map((x: { id: string }) => x.id).join(", ");
    case "created_time": case "last_edited_time": return p[p.type] ?? "";
    case "created_by": case "last_edited_by": return p[p.type]?.name ?? p[p.type]?.id ?? "";
    case "files": return (p.files ?? []).map((x: { name?: string }) => x.name ?? "").join(", ");
    case "unique_id": return p.unique_id ? `${p.unique_id.prefix ? p.unique_id.prefix + "-" : ""}${p.unique_id.number}` : "";
    case "formula": return p.formula ? notionValue({ type: p.formula.type, [p.formula.type]: p.formula[p.formula.type] }) : "";
    case "rollup": return p.rollup?.type === "array" ? (p.rollup.array ?? []).map((x: unknown) => notionValue(x)).join(", ") : p.rollup ? notionValue({ type: p.rollup.type, [p.rollup.type]: p.rollup[p.rollup.type] }) : "";
    default: return "";
  }
}
export function flattenPage(page: any): Record<string, unknown> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const row: Record<string, unknown> = { id: page.id, url: page.url };
  for (const [name, prop] of Object.entries(page.properties ?? {})) row[name in row ? `${name}_propiedad` : name] = notionValue(prop);
  return row;
}
async function notionSchema(a: Account, secrets: Record<string, string>, id: string): Promise<Record<string, { type: string }>> {
  const r = await notionFetch(a, secrets, "GET", `/${nDataSource(a) ? "data_sources" : "databases"}/${id}`);
  return r.properties ?? {};
}
async function notionRead(a: Account, secrets: Record<string, string>, p: P) {
  const id = notionId(str(p.database)); if (!id) throw new ConnError("Falta la base de Notion: pega su dirección o su id (32 letras y números).");
  const limit = num(p.limit, 100, 1, 500);
  let filter: unknown;
  if (p.filter !== undefined && p.filter !== "") filter = typeof p.filter === "string" ? asObject(p.filter, "Filtro") : p.filter;
  else if (str(p.filterProp).trim()) {
    const prop = str(p.filterProp).trim(), schema = await notionSchema(a, secrets, id), def = schema[prop];
    if (!def) throw new ConnError(`La base no tiene una propiedad «${prop}». Tiene: ${Object.keys(schema).join(", ")}.`);
    const v = p.filterValue, t = def.type;
    const cond = t === "number" ? { equals: parseNumber(v) } : t === "checkbox" ? { equals: truthyVal(v) } : t === "multi_select" ? { contains: str(v) } : t === "date" ? { equals: str(v) } : { equals: str(v) };
    if (!["title", "rich_text", "number", "checkbox", "select", "multi_select", "status", "date", "url", "email", "phone_number"].includes(t)) throw new ConnError(`No se puede filtrar por una propiedad de tipo «${t}».`);
    filter = { property: prop, [t]: cond };
  }
  const rows: Array<Record<string, unknown>> = [], base = `/${nDataSource(a) ? "data_sources" : "databases"}/${id}/query`;
  let cursor: string | undefined;
  do {
    const r = await notionFetch(a, secrets, "POST", base, { page_size: Math.min(100, limit - rows.length), ...(cursor ? { start_cursor: cursor } : {}), ...(filter ? { filter } : {}) });
    for (const pg of r.results ?? []) if (pg.object !== "database" && pg.object !== "data_source") rows.push(flattenPage(pg));
    cursor = r.has_more && rows.length < limit ? r.next_cursor : undefined;
  } while (cursor);
  return rows.slice(0, limit);
}
const chunks = (s: string) => { const out: string[] = []; for (let i = 0; i < Math.max(s.length, 1); i += 2000) out.push(s.slice(i, i + 2000)); return out; };
/** Valor simple → propiedad de Notion según su tipo en la base. Devuelve undefined si no hay nada que poner. */
export function notionProperty(name: string, type: string, v: unknown): unknown {
  if (v === null || v === undefined || v === "") return undefined;
  switch (type) {
    case "title": return { title: chunks(str(v)).map(c => ({ type: "text", text: { content: c } })) };
    case "rich_text": return { rich_text: chunks(str(v)).map(c => ({ type: "text", text: { content: c } })) };
    case "number": { const n = parseNumber(v); if (Number.isNaN(n)) throw new ConnError(`«${name}» es de tipo número y «${clip(str(v), 30)}» no lo es.`); return { number: n }; }
    case "select": return { select: { name: str(v).slice(0, 100) } };
    case "status": return { status: { name: str(v).slice(0, 100) } };
    case "multi_select": return { multi_select: asList(v).map(x => ({ name: x.slice(0, 100) })) };
    case "date": { const d = typeof v === "object" ? v as { start?: string; end?: string } : { start: str(v) }; if (!d.start || Number.isNaN(Date.parse(d.start))) throw new ConnError(`«${name}» es una fecha y «${clip(str(d.start), 30)}» no se entiende (usa AAAA-MM-DD).`); return { date: { start: d.start, ...(d.end ? { end: d.end } : {}) } }; }
    case "checkbox": return { checkbox: truthyVal(v) };
    case "url": return { url: str(v) };
    case "email": return { email: str(v) };
    case "phone_number": return { phone_number: str(v) };
    default: throw new ConnError(`Pradera no sabe escribir propiedades de tipo «${type}» (${name}). Usa título, texto, número, selección, fecha, casilla, enlace, correo o teléfono.`);
  }
}
async function notionCreate(a: Account, secrets: Record<string, string>, p: P) {
  const id = notionId(str(p.database)); if (!id) throw new ConnError("Falta la base de Notion: pega su dirección o su id.");
  const given = asObject(p.properties, "Propiedades"); if (!Object.keys(given).length) throw new ConnError("Faltan las propiedades de la página, por ejemplo {\"Nombre\": \"Tarea nueva\", \"Estado\": \"Pendiente\"}.");
  const schema = await notionSchema(a, secrets, id), props: Record<string, unknown> = {}, unknown: string[] = [];
  for (const [k, v] of Object.entries(given)) { const def = schema[k] ?? schema[Object.keys(schema).find(n => n.toLowerCase() === k.toLowerCase()) ?? ""]; if (!def) { unknown.push(k); continue; } const real = schema[k] ? k : Object.keys(schema).find(n => n.toLowerCase() === k.toLowerCase())!; const conv = notionProperty(real, def.type, v); if (conv !== undefined) props[real] = conv; }
  if (unknown.length) throw new ConnError(`La base no tiene estas propiedades: ${unknown.join(", ")}. Tiene: ${Object.keys(schema).join(", ")}.`);
  const r = await notionFetch(a, secrets, "POST", "/pages", { parent: nDataSource(a) ? { type: "data_source_id", data_source_id: id } : { database_id: id }, properties: props });
  return { id: r.id, url: r.url };
}

// ================================================================ GitHub
const GH = "https://api.github.com";
async function ghFetch(a: Account, secrets: Record<string, string>, method: string, url: string, payload?: unknown): Promise<any> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const sec = [secrets.token];
  const res = await call("GitHub", GH + url, { method, headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "Pradera-VSCode", authorization: `Bearer ${secrets.token}`, ...(payload !== undefined ? { "content-type": "application/json" } : {}) }, body: payload !== undefined ? JSON.stringify(payload) : undefined }, sec), b = await body(res);
  if (res.ok) return b.json ?? {};
  throw httpError("GitHub", a.name, res.status, b, sec, { 401: `GitHub no aceptó el token de la cuenta «${a.name}» (401): puede haber vencido. Crea uno nuevo y cámbialo en Tools y MCP → Cuentas.`, 404: "GitHub no encuentra ese repositorio, issue o PR. Ojo: GitHub también responde 404 cuando el token no tiene acceso al repositorio privado.", 410: "Ese repositorio tiene los issues desactivados.", 422: `GitHub no aceptó los datos (${detailText(b)}).` });
}
const detailText = (b: Body) => clip([b.json?.message, ...(Array.isArray(b.json?.errors) ? b.json.errors.map((e: { message?: string; field?: string; code?: string }) => e.message ?? `${e.field}: ${e.code}`) : [])].filter(Boolean).join("; ") || b.text, 160);
const needRepo = (v: unknown) => { const r = githubRepo(str(v)); if (!r) throw new ConnError("Falta el repositorio: escríbelo como dueño/nombre (por ejemplo mi-empresa/mi-app) o pega su dirección de GitHub."); return r; };
async function githubIssues(a: Account, secrets: Record<string, string>, p: P) {
  const repo = needRepo(p.repo), kind = str(p.what) === "pulls" ? "pulls" : "issues", state = ["open", "closed", "all"].includes(str(p.state)) ? str(p.state) : "open", limit = num(p.limit, 30, 1, 300);
  const labels = asList(p.labels).join(","), rows: Array<Record<string, unknown>> = [];
  for (let page = 1; page <= 10 && rows.length < limit; page++) {
    const q = new URLSearchParams({ state, per_page: String(Math.min(100, Math.max(limit, 30))), page: String(page) });
    if (kind === "issues" && labels) q.set("labels", labels);
    const list = await ghFetch(a, secrets, "GET", `/repos/${repo}/${kind}?${q}`) as any[];   // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const i of list) {
      if (kind === "issues" && i.pull_request) continue;
      rows.push({ numero: i.number, titulo: i.title, estado: i.state, autor: i.user?.login ?? "", etiquetas: (i.labels ?? []).map((l: { name?: string }) => (typeof l === "string" ? l : l.name)).join(", "), asignados: (i.assignees ?? []).map((u: { login: string }) => u.login).join(", "), comentarios: i.comments ?? "", creado: i.created_at, actualizado: i.updated_at, url: i.html_url, cuerpo: clip(i.body ?? "", 500), ...(kind === "pulls" ? { rama: i.head?.ref ?? "", borrador: !!i.draft } : {}) });
    }
    if (list.length < Math.min(100, Math.max(limit, 30))) break;
  }
  return rows.slice(0, limit);
}
async function githubCreate(a: Account, secrets: Record<string, string>, p: P) {
  const repo = needRepo(p.repo), title = str(p.issueTitle).trim(); if (!title) throw new ConnError("Falta el título del issue.");
  const r = await ghFetch(a, secrets, "POST", `/repos/${repo}/issues`, { title: title.slice(0, 256), body: str(p.body).slice(0, 65_000), ...(asList(p.labels).length ? { labels: asList(p.labels) } : {}), ...(asList(p.assignees).length ? { assignees: asList(p.assignees) } : {}) });
  return { numero: r.number, url: r.html_url, id: r.id };
}
async function githubComment(a: Account, secrets: Record<string, string>, p: P) {
  const repo = needRepo(p.repo), n = str(p.number).match(/(\d+)\D*$/)?.[1], text = str(p.body).trim();
  if (!n) throw new ConnError("Falta el número del issue o PR (por ejemplo 42 o #42)."); if (!text) throw new ConnError("El comentario está vacío.");
  const r = await ghFetch(a, secrets, "POST", `/repos/${repo}/issues/${n}/comments`, { body: text.slice(0, 65_000) });
  return { id: r.id, url: r.html_url, numero: Number(n) };
}
export { scrub };
