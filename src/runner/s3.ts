import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { call, body, ConnError, scrub, str, num, clip } from "./http";

/**
 * Almacenamiento compatible con S3 (Amazon S3, Cloudflare R2, MinIO…) con firma AWS Signature V4 hecha a mano (sin SDK).
 * Siempre con URL «path-style»: <endpoint>/<bucket>/<clave>. Spec: docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv4-create-signed-request.html
 */
export interface S3Ctx { name: string; endpoint: string; region: string; bucket: string; accessKey: string; secret: string; secrets: string[] }
export function s3Ctx(account: { name: string; fields: Record<string, string> }, secrets: Record<string, string>): S3Ctx {
  const f = account.fields;
  return { name: account.name, endpoint: (f.endpoint ?? "").replace(/\/+$/, ""), region: f.region ?? "", bucket: f.bucket ?? "", accessKey: f.accessKey ?? "", secret: secrets.secret, secrets: [secrets.secret] };
}
const MAX_BYTES = 100 * 1024 * 1024;
const sha256 = (d: Buffer | string) => crypto.createHash("sha256").update(d).digest("hex");
const hmac = (k: Buffer | string, d: string) => crypto.createHmac("sha256", k).update(d).digest();
/** Codificación URI de AWS: todo menos letras, números y -_.~ ; la «/» se conserva en rutas. */
export const awsEncode = (s: string, keepSlash = false) => { const e = encodeURIComponent(s).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase()); return keepSlash ? e.replace(/%2F/g, "/") : e; };

export interface SignInput { method: string; url: URL; region: string; accessKey: string; secretKey: string; headers?: Record<string, string>; payloadHash: string; now?: Date; service?: string }
/** Cabeceras firmadas (authorization, x-amz-date, x-amz-content-sha256 + las que se pasen). `host` se firma pero no se devuelve: lo pone fetch. */
export function signV4(o: SignInput): Record<string, string> {
  const amzDate = (o.now ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, ""), day = amzDate.slice(0, 8), service = o.service ?? "s3";
  const all: Record<string, string> = {};
  for (const [k, v] of Object.entries(o.headers ?? {})) all[k.toLowerCase()] = String(v).trim().replace(/\s+/g, " ");
  all.host = o.url.host; all["x-amz-content-sha256"] = o.payloadHash; all["x-amz-date"] = amzDate;
  const names = Object.keys(all).sort(), signed = names.join(";");
  const query = [...o.url.searchParams.entries()].map(([k, v]) => [awsEncode(k), awsEncode(v)] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("&");
  const canonical = [o.method.toUpperCase(), awsEncode(decodeURIComponent(o.url.pathname || "/"), true), query, names.map(n => `${n}:${all[n]}\n`).join(""), signed, o.payloadHash].join("\n");
  const scope = `${day}/${o.region}/${service}/aws4_request`, toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac("AWS4" + o.secretKey, day), o.region), service), "aws4_request");
  const signature = crypto.createHmac("sha256", key).update(toSign).digest("hex");
  const out: Record<string, string> = { ...(o.headers ?? {}), "x-amz-date": amzDate, "x-amz-content-sha256": o.payloadHash, authorization: `AWS4-HMAC-SHA256 Credential=${o.accessKey}/${scope},SignedHeaders=${signed},Signature=${signature}` };
  return out;
}

const cleanKey = (k: string) => k.trim().replace(/^\/+/, "");
function objectUrl(c: S3Ctx, key: string, query: Record<string, string> = {}): URL {
  const u = new URL(`${c.endpoint}/${awsEncode(c.bucket)}${key ? "/" + awsEncode(key, true) : ""}`);
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  return u;
}
async function send(c: S3Ctx, method: string, url: URL, payload: Buffer | undefined, headers: Record<string, string> = {}, timeout = 60_000) {
  const h = signV4({ method, url, region: c.region, accessKey: c.accessKey, secretKey: c.secret, headers, payloadHash: sha256(payload ?? "") });
  const res = await call("el almacenamiento", url.toString(), { method, headers: h, body: payload ? new Uint8Array(payload) : undefined }, c.secrets, timeout);
  return res;
}
const xml = (s: string, tag: string) => { const m = s.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)); return m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&") : ""; };
export async function s3Fail(c: S3Ctx, res: Response): Promise<ConnError> {
  const text = await res.text().catch(() => ""), code = xml(text, "Code"), msg = xml(text, "Message"), tail = ` (${code || res.status}${msg ? ": " + clip(msg, 100) : ""})`;
  let m: string;
  if (/SignatureDoesNotMatch|InvalidAccessKeyId|AuthorizationHeaderMalformed/i.test(code) || res.status === 401) m = `El almacenamiento no aceptó las llaves de la cuenta «${c.name}»${tail}. Revisa el access key, el secret, la región y el endpoint en Tools y MCP → Cuentas.`;
  else if (/RequestTimeTooSkewed/i.test(code)) m = "El reloj de tu equipo está desfasado respecto al servicio: ajusta la fecha y hora y reintenta.";
  else if (code === "NoSuchBucket") m = `No existe el bucket «${c.bucket}» en ese endpoint${tail}. Revisa el nombre del bucket y el endpoint de la cuenta «${c.name}».`;
  else if (code === "NoSuchKey" || res.status === 404) m = `No encontré ese archivo en el bucket «${c.bucket}»${tail}. Revisa la clave (la ruta dentro del bucket).`;
  else if (res.status === 403) m = `El almacenamiento negó el permiso${tail}. Revisa que la llave de la cuenta «${c.name}» pueda leer y escribir en el bucket «${c.bucket}».`;
  else if (res.status >= 500) m = `El almacenamiento tuvo un problema de su lado (${res.status}). Inténtalo de nuevo más tarde.`;
  else m = `El almacenamiento respondió ${res.status}${tail}`;
  return new ConnError(scrub(m, c.secrets), res.status);
}

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".pdf": "application/pdf", ".txt": "text/plain", ".csv": "text/csv", ".json": "application/json", ".html": "text/html", ".mp4": "video/mp4", ".zip": "application/zip", ".md": "text/markdown" };
export async function s3Upload(c: S3Ctx, p: Record<string, unknown>, expand: (p: string) => string) {
  const file = str(p.path).trim(); if (!file) throw new ConnError("Falta el archivo a subir.");
  const src = expand(file), st = await fs.stat(src).catch(() => null);
  if (!st?.isFile()) throw new ConnError(`No encuentro el archivo a subir: ${src}`);
  if (st.size > MAX_BYTES) throw new ConnError("Ese archivo pesa más de 100 MB: es demasiado para subirlo desde un flujo.");
  let key = cleanKey(str(p.key)); if (!key || key.endsWith("/")) key += path.basename(src);
  const bytes = await fs.readFile(src);
  const res = await send(c, "PUT", objectUrl(c, key), bytes, { "content-type": TYPES[path.extname(src).toLowerCase()] ?? "application/octet-stream" }, 600_000);
  if (!res.ok) throw await s3Fail(c, res);
  await res.text().catch(() => "");
  return { clave: key, bucket: c.bucket, bytes: bytes.length, etag: (res.headers.get("etag") ?? "").replace(/"/g, "") };
}
/** Borra un objeto. Que ya no exista cuenta como borrado. */
export async function s3Delete(c: S3Ctx, clave: string): Promise<void> {
  const key = cleanKey(clave); if (!key || key.endsWith("/")) throw new ConnError("Falta la clave del archivo a borrar.");
  const res = await send(c, "DELETE", objectUrl(c, key), undefined);
  if (!res.ok && res.status !== 404) throw await s3Fail(c, res);
  await res.text().catch(() => "");
}
export async function s3Download(c: S3Ctx, p: Record<string, unknown>, expand: (p: string) => string) {
  const key = cleanKey(str(p.key)); if (!key) throw new ConnError("Falta la clave del archivo (su ruta dentro del bucket).");
  const dest0 = str(p.path).trim(); if (!dest0) throw new ConnError("Falta dónde guardar el archivo.");
  const res = await send(c, "GET", objectUrl(c, key), undefined, {}, 600_000);
  if (!res.ok) throw await s3Fail(c, res);
  const len = Number(res.headers.get("content-length")); if (len > MAX_BYTES) { await res.body?.cancel().catch(() => {}); throw new ConnError("Ese archivo pesa más de 100 MB: es demasiado para descargarlo desde un flujo."); }
  const buf = Buffer.from(await res.arrayBuffer());
  let dest = expand(dest0);
  if (/[\\/]$/.test(dest0) || await fs.stat(dest).then(s => s.isDirectory(), () => false)) dest = path.join(dest, key.split("/").pop()!.replace(/[<>:"\\|?*\x00-\x1f]/g, "_") || "archivo");
  await fs.mkdir(path.dirname(dest), { recursive: true }); await fs.writeFile(dest, buf);
  return { archivo: dest, clave: key, bytes: buf.length };
}
export async function s3List(c: S3Ctx, p: Record<string, unknown>) {
  const limit = num(p.limit, 200, 1, 5000), prefix = cleanKey(str(p.prefix)), out: Array<Record<string, unknown>> = [];
  let token = "";
  do {
    const q: Record<string, string> = { "list-type": "2", "max-keys": String(Math.min(1000, limit - out.length)) };
    if (prefix) q.prefix = prefix; if (token) q["continuation-token"] = token;
    const res = await send(c, "GET", objectUrl(c, "", q), undefined);
    if (!res.ok) throw await s3Fail(c, res);
    const text = await res.text();
    for (const m of text.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.push({ clave: xml(m[1], "Key"), tamano: Number(xml(m[1], "Size")) || 0, modificado: xml(m[1], "LastModified"), etag: xml(m[1], "ETag").replace(/"/g, "") });
    token = xml(text, "IsTruncated") === "true" && out.length < limit ? xml(text, "NextContinuationToken") : "";
  } while (token);
  return out.slice(0, limit);
}
export async function s3Test(c: S3Ctx): Promise<string> {
  const res = await send(c, "GET", objectUrl(c, "", { "list-type": "2", "max-keys": "1" }), undefined);
  if (!res.ok) throw await s3Fail(c, res);
  await res.text().catch(() => "");
  return `Conectada al bucket «${c.bucket}». Las llaves sirven para leer.`;
}
