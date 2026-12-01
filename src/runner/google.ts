import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { call, body, httpError, ConnError, scrub, str, num, truthyVal, asObject, clip } from "./http";
import { spreadsheetId, driveFolderId, driveFileId } from "../services";

/**
 * Google con CUENTA DE SERVICIO (sin abrir el navegador): se firma un JWT RS256 con la clave privada y se cambia por un token de acceso.
 *  - JWT y endpoint: https://developers.google.com/identity/protocols/oauth2/service-account
 *  - Sheets v4: values.get / values.append / values.batchUpdate · Drive v3: files.list / files.get (alt=media | export) / files.create
 * La cuenta de servicio solo ve lo que se COMPARTE con su correo (client_email).
 */
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const SCOPE_SHEETS = "https://www.googleapis.com/auth/spreadsheets";
export const SCOPE_DRIVE = "https://www.googleapis.com/auth/drive";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const MAX_DOWNLOAD = 200 * 1024 * 1024, MAX_UPLOAD = 100 * 1024 * 1024, SIMPLE_UPLOAD = 5 * 1024 * 1024;

export interface GoogleKey { client_email: string; private_key: string; private_key_id?: string }
export interface GCtx { name: string; email: string; key: GoogleKey; secrets: string[] }
export function googleCtx(account: { name: string }, secrets: Record<string, string>): GCtx {
  const key = JSON.parse(secrets.key) as GoogleKey;
  return { name: account.name, email: key.client_email, key, secrets: [secrets.key, key.private_key, key.private_key_id ?? ""] };
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
/** JWT firmado (RS256) listo para pedir el token. Exportada para poder verificar su estructura y firma. */
export function signJwt(key: GoogleKey, scope: string, nowMs = Date.now()): string {
  const iat = Math.floor(nowMs / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT", ...(key.private_key_id ? { kid: key.private_key_id } : {}) }));
  const claims = b64u(JSON.stringify({ iss: key.client_email, scope, aud: GOOGLE_TOKEN_URL, iat, exp: iat + 3600 }));
  const sig = crypto.createSign("RSA-SHA256").update(`${head}.${claims}`).sign(key.private_key);
  return `${head}.${claims}.${b64u(sig)}`;
}

const tokens = new Map<string, { token: string; exp: number }>();
export const resetGoogleTokens = () => tokens.clear();
export async function googleToken(g: GCtx, scope: string, fresh = false): Promise<string> {
  const ck = `${g.key.client_email}|${scope}|${crypto.createHash("sha256").update(g.key.private_key).digest("hex").slice(0, 12)}`, now = Date.now(), hit = tokens.get(ck);
  if (!fresh && hit && hit.exp - 60_000 > now) return hit.token;
  let jwt: string;
  try { jwt = signJwt(g.key, scope, now); } catch { throw new ConnError(`La clave de la cuenta «${g.name}» no se pudo usar para firmar (¿está cortada?). Vuelve a cargar el archivo .json en Tools y MCP → Cuentas.`); }
  const res = await call("Google", GOOGLE_TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }).toString() }, g.secrets);
  const b = await body(res);
  if (!res.ok || !b.json?.access_token) {
    const why = String(b.json?.error_description ?? b.json?.error ?? "");
    throw new ConnError(scrub(res.status === 400 || res.status === 401 ? `Google no aceptó la clave de la cuenta «${g.name}» (${why || res.status}). Revisa que la clave no esté revocada y que la fecha y hora de tu equipo sean correctas.` : `Google no entregó el acceso (${res.status}). ${clip(why, 120)}`, g.secrets), res.status);
  }
  tokens.set(ck, { token: b.json.access_token, exp: now + (Number(b.json.expires_in) || 3600) * 1000 });
  return b.json.access_token;
}

type What = "planilla" | "carpeta" | "archivo";
async function gapi(g: GCtx, scope: string, url: string, init: RequestInit = {}, what: What = "planilla"): Promise<{ res: Response; b: Awaited<ReturnType<typeof body>> }> {
  for (let attempt = 0; ; attempt++) {
    const token = await googleToken(g, scope, attempt > 0);
    const res = await call("Google", url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` } }, g.secrets, 60_000);
    if (res.status === 401 && attempt === 0) { await res.text().catch(() => ""); continue; }
    const b = await body(res);
    if (res.ok) return { res, b };
    throw googleError(g, res.status, b, what);
  }
}
export function googleError(g: GCtx, status: number, b: Awaited<ReturnType<typeof body>>, what: What) {
  const d = String(b.json?.error?.message ?? b.text ?? ""), reason = JSON.stringify(b.json?.error?.errors ?? b.json?.error?.details ?? "") + String(b.json?.error?.status ?? "");
  const share = `Revisa el id y COMPARTE la ${what} con ${g.email} (como Editor si vas a escribir).`;
  let msg: string | undefined;
  if (/SERVICE_DISABLED|has not been used in project|is disabled/i.test(d + reason)) msg = `La API de Google no está activada en tu proyecto de Google Cloud (${clip(d, 90)}). Actívala en «APIs y servicios» y vuelve a probar.`;
  else if (status === 404 || (status === 403 && /PERMISSION_DENIED|forbidden|insufficientFilePermissions|notFound/i.test(d + reason))) msg = `No pude abrir la ${what}. ${share} (Google dice: ${clip(d, 100) || status})`;
  else if (status === 400 && /Unable to parse range/i.test(d)) msg = `No encontré esa pestaña o rango en la planilla (${clip(d, 100)}). Revisa el nombre de la pestaña, con sus mayúsculas.`;
  else if (status === 403 && /storageQuotaExceeded|storage quota/i.test(d + reason)) msg = `Una cuenta de servicio no tiene espacio propio en Drive: sube a una carpeta de un «Drive compartido» (Shared Drive) donde ${g.email} sea miembro.`;
  return httpError("Google", g.name, status, b, g.secrets, msg ? { [status]: msg } : {});
}

// ================================================================ Sheets
const A1 = (tab: string, rng: string) => (tab ? `'${tab.replace(/'/g, "''")}'!${rng}` : rng);
const colLetter = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const norm = (v: unknown) => str(v).trim().toLowerCase();
const cell = (v: unknown): string | number | boolean => (v == null ? "" : typeof v === "number" || typeof v === "boolean" ? v : typeof v === "string" ? v.slice(0, 50_000) : JSON.stringify(v).slice(0, 50_000));
const needSheet = (v: unknown) => { const id = spreadsheetId(str(v)); if (!id) throw new ConnError("Falta la planilla: pega su dirección (https://docs.google.com/spreadsheets/d/…) o su id."); return id; };
async function values(g: GCtx, id: string, range: string): Promise<string[][]> {
  const { b } = await gapi(g, SCOPE_SHEETS, `${SHEETS}/${id}/values/${encodeURIComponent(range)}?majorDimension=ROWS`);
  return Array.isArray(b.json?.values) ? b.json.values : [];
}
/** «Ventas» → pestaña completa; «Ventas!A1:F20» o «A1:F20» → tal cual. */
const rangeOf = (r: string) => { const t = r.trim(); if (!t) return "A:ZZ"; if (t.includes("!") || /^[A-Za-z]{1,3}\d*:[A-Za-z]{1,3}\d*$/.test(t)) return t; return A1(t, ""); };
export const rangeForRead = (r: string) => rangeOf(r).replace(/!$/, "");

export function rowsByHeader(vals: string[][]): Array<Record<string, string>> {
  const head = (vals[0] ?? []).map(x => str(x).trim()), used = new Map<string, number>();
  const names = head.map((h, i) => { const base = h || `columna_${i + 1}`, n = (used.get(base) ?? 0) + 1; used.set(base, n); return n > 1 ? `${base}_${n}` : base; });
  const width = Math.max(names.length, ...vals.slice(1).map(r => r.length));
  for (let i = names.length; i < width; i++) names.push(`columna_${i + 1}`);
  return vals.slice(1).filter(r => r.some(c => str(c).trim() !== "")).map(r => Object.fromEntries(names.map((n, i) => [n, r[i] === undefined ? "" : String(r[i])])));
}
export async function sheetsRead(g: GCtx, p: Record<string, unknown>) {
  const id = needSheet(p.sheet), limit = num(p.limit, 1000, 1, 20_000);
  const rows = rowsByHeader(await values(g, id, rangeForRead(str(p.range))));
  return rows.slice(0, limit);
}
export async function sheetsAppend(g: GCtx, p: Record<string, unknown>, asRows: (v: unknown) => Record<string, unknown>[]) {
  const id = needSheet(p.sheet), tab = str(p.range).trim(), rows = asRows(p.rows);
  if (!rows.length) return { agregadas: 0, cabecera_creada: false, columnas_ignoradas: [] as string[] };
  if (rows.some(r => !r || typeof r !== "object" || Array.isArray(r))) throw new ConnError("Las filas a agregar deben ser objetos como {\"nombre\": \"Ana\", \"monto\": 100}.");
  const head = ((await values(g, id, A1(tab, "A1:ZZ1")))[0] ?? []).map(x => str(x).trim());
  let header = head, created = false;
  if (!head.some(Boolean)) { header = [...new Set(rows.flatMap(r => Object.keys(r)))]; created = true; }
  const lookup = new Map(header.map((h, i) => [norm(h), i] as const)), ignored = new Set<string>();
  const data = rows.map(r => { const out: Array<string | number | boolean> = header.map(() => ""); for (const [k, v] of Object.entries(r)) { const i = lookup.get(norm(k)); if (i === undefined) ignored.add(k); else out[i] = cell(v); } return out; });
  const { b } = await gapi(g, SCOPE_SHEETS, `${SHEETS}/${id}/values/${encodeURIComponent(A1(tab, "A1"))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ majorDimension: "ROWS", values: created ? [header, ...data] : data }) });
  return { agregadas: rows.length, cabecera_creada: created, rango: b.json?.updates?.updatedRange ?? "", columnas_ignoradas: [...ignored] };
}
export async function sheetsUpdate(g: GCtx, p: Record<string, unknown>) {
  const id = needSheet(p.sheet), tab = str(p.range).trim(), keyCol = str(p.key).trim(), keyVal = str(p.keyValue).trim();
  const changes = asObject(p.values, "Valores a cambiar");
  if (!keyCol) throw new ConnError("Falta el nombre de la columna clave (por ejemplo «id» o «correo»).");
  if (!keyVal) throw new ConnError("Falta el valor de la clave: sin él no se sabe qué fila actualizar.");
  if (!Object.keys(changes).length) throw new ConnError("No hay valores para cambiar: indica {\"columna\": \"valor nuevo\"}.");
  const vals = await values(g, id, tab ? A1(tab, "").replace(/!$/, "") : "A:ZZ");
  const header = (vals[0] ?? []).map(x => str(x).trim()), ci = header.findIndex(h => norm(h) === norm(keyCol));
  if (ci < 0) throw new ConnError(`No existe la columna «${keyCol}» en la hoja${header.filter(Boolean).length ? ` (tiene: ${header.filter(Boolean).join(", ")})` : " (está vacía)"}.`);
  const cols = Object.keys(changes).map(k => ({ k, i: header.findIndex(h => norm(h) === norm(k)) })), missing = cols.filter(c => c.i < 0).map(c => c.k);
  if (missing.length) throw new ConnError(`No existen estas columnas en la hoja: ${missing.join(", ")}. Tiene: ${header.filter(Boolean).join(", ")}.`);
  const at = vals.findIndex((r, i) => i > 0 && norm(r[ci]) === norm(keyVal));
  if (at < 0) {
    if (!truthyVal(p.create)) return { encontrada: false, actualizada: false, agregada: false };
    const row = header.map(() => "" as string | number | boolean); row[ci] = keyVal; for (const c of cols) row[c.i] = cell(changes[c.k]);
    await gapi(g, SCOPE_SHEETS, `${SHEETS}/${id}/values/${encodeURIComponent(A1(tab, "A1"))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ majorDimension: "ROWS", values: [row] }) });
    return { encontrada: false, actualizada: false, agregada: true };
  }
  const data = cols.map(c => ({ range: A1(tab, `${colLetter(c.i)}${at + 1}`), values: [[cell(changes[c.k])]] }));
  await gapi(g, SCOPE_SHEETS, `${SHEETS}/${id}/values:batchUpdate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ valueInputOption: "RAW", data }) });
  return { encontrada: true, actualizada: true, agregada: false, fila: at + 1, cambios: data.length };
}

// ================================================================ Drive
const DRIVE_FIELDS = "id,name,mimeType,size,modifiedTime,webViewLink";
const MIME_BY_EXT: Record<string, string> = { ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".txt": "text/plain", ".csv": "text/csv", ".json": "application/json", ".html": "text/html", ".md": "text/markdown", ".zip": "application/zip",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation", ".mp4": "video/mp4", ".mp3": "audio/mpeg" };
const EXPORTS: Record<string, [mime: string, ext: string]> = { "application/vnd.google-apps.document": ["application/pdf", ".pdf"], "application/vnd.google-apps.spreadsheet": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx"], "application/vnd.google-apps.presentation": ["application/pdf", ".pdf"], "application/vnd.google-apps.drawing": ["image/png", ".png"] };
export async function driveList(g: GCtx, p: Record<string, unknown>) {
  const id = driveFolderId(str(p.folder)); if (!id) throw new ConnError("Falta la carpeta: pega su dirección de Drive (…/folders/…) o su id.");
  const limit = num(p.limit, 200, 1, 2000), out: Array<Record<string, unknown>> = [];
  let page = "";
  do {
    const q = new URLSearchParams({ q: `'${id}' in parents and trashed = false`, fields: `nextPageToken,files(${DRIVE_FIELDS})`, pageSize: String(Math.min(limit - out.length, 1000)), orderBy: "name", supportsAllDrives: "true", includeItemsFromAllDrives: "true" });
    if (page) q.set("pageToken", page);
    const { b } = await gapi(g, SCOPE_DRIVE, `${DRIVE}/files?${q}`, {}, "carpeta");
    for (const f of b.json?.files ?? []) out.push({ id: f.id, nombre: f.name, tipo: f.mimeType, es_carpeta: f.mimeType === "application/vnd.google-apps.folder", tamano: f.size === undefined ? "" : Number(f.size), modificado: f.modifiedTime ?? "", enlace: f.webViewLink ?? "" });
    page = out.length < limit ? b.json?.nextPageToken ?? "" : "";
  } while (page);
  return out;
}
export async function driveDownload(g: GCtx, p: Record<string, unknown>, expand: (p: string) => string) {
  const id = driveFileId(str(p.file)); if (!id) throw new ConnError("Falta el archivo: pega su dirección de Drive o su id.");
  const dest0 = str(p.path).trim(); if (!dest0) throw new ConnError("Falta dónde guardar el archivo.");
  const { b: meta } = await gapi(g, SCOPE_DRIVE, `${DRIVE}/files/${id}?fields=id,name,mimeType,size&supportsAllDrives=true`, {}, "archivo");
  const name = String(meta.json?.name ?? id), mime = String(meta.json?.mimeType ?? ""), exp = EXPORTS[mime];
  if (mime === "application/vnd.google-apps.folder") throw new ConnError("Eso es una carpeta, no un archivo. Usa «Listar archivos de una carpeta».");
  if (mime.startsWith("application/vnd.google-apps.") && !exp) throw new ConnError(`Los archivos de tipo «${mime.replace("application/vnd.google-apps.", "")}» de Google no se pueden descargar.`);
  if (Number(meta.json?.size) > MAX_DOWNLOAD) throw new ConnError("Ese archivo pesa más de 200 MB: es demasiado para descargarlo desde un flujo.");
  const url = exp ? `${DRIVE}/files/${id}/export?mimeType=${encodeURIComponent(exp[0])}` : `${DRIVE}/files/${id}?alt=media&supportsAllDrives=true`;
  const token = await googleToken(g, SCOPE_DRIVE);
  const res = await call("Google", url, { headers: { authorization: `Bearer ${token}` } }, g.secrets, 300_000);
  if (!res.ok) throw googleError(g, res.status, await body(res), "archivo");
  const buf = Buffer.from(await res.arrayBuffer());
  let dest = expand(dest0);
  const isDir = /[\\/]$/.test(dest0) || await fs.stat(dest).then(s => s.isDirectory(), () => false);
  if (isDir) dest = path.join(dest, safeName(exp && !name.toLowerCase().endsWith(exp[1]) ? name + exp[1] : name));
  await fs.mkdir(path.dirname(dest), { recursive: true }); await fs.writeFile(dest, buf);
  return { archivo: dest, nombre: name, bytes: buf.length };
}
const safeName = (n: string) => n.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 150) || "archivo";
export async function driveUpload(g: GCtx, p: Record<string, unknown>, expand: (p: string) => string) {
  const file = str(p.path).trim(); if (!file) throw new ConnError("Falta el archivo a subir.");
  const folder = driveFolderId(str(p.folder)); if (!folder) throw new ConnError("Falta la carpeta de destino: pega su dirección de Drive o su id.");
  const src = expand(file), st = await fs.stat(src).catch(() => null);
  if (!st?.isFile()) throw new ConnError(`No encuentro el archivo a subir: ${src}`);
  if (st.size > MAX_UPLOAD) throw new ConnError("Ese archivo pesa más de 100 MB: es demasiado para subirlo desde un flujo.");
  const bytes = await fs.readFile(src), name = str(p.name).trim() || path.basename(src), mime = MIME_BY_EXT[path.extname(name).toLowerCase()] ?? "application/octet-stream";
  const meta = JSON.stringify({ name, parents: [folder] }), fields = "id,name,webViewLink";
  let created: { id?: string; name?: string; webViewLink?: string } | undefined;
  if (bytes.length <= SIMPLE_UPLOAD) {
    const bd = `pradera${crypto.randomBytes(12).toString("hex")}`;
    const payload = Buffer.concat([Buffer.from(`--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${bd}\r\nContent-Type: ${mime}\r\n\r\n`), bytes, Buffer.from(`\r\n--${bd}--`)]);
    created = (await gapi(g, SCOPE_DRIVE, `${UPLOAD}?uploadType=multipart&supportsAllDrives=true&fields=${fields}`, { method: "POST", headers: { "content-type": `multipart/related; boundary=${bd}` }, body: new Uint8Array(payload) }, "carpeta")).b.json;
  } else {
    const { res } = await gapi(g, SCOPE_DRIVE, `${UPLOAD}?uploadType=resumable&supportsAllDrives=true&fields=${fields}`, { method: "POST", headers: { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": mime, "x-upload-content-length": String(bytes.length) }, body: meta }, "carpeta");
    const loc = res.headers.get("location"); if (!loc) throw new ConnError("Google no entregó dónde subir el archivo grande. Inténtalo de nuevo.");
    const up = await call("Google", loc, { method: "PUT", headers: { authorization: `Bearer ${await googleToken(g, SCOPE_DRIVE)}`, "content-type": mime }, body: new Uint8Array(bytes) }, g.secrets, 600_000);
    const ub = await body(up); if (!up.ok) throw googleError(g, up.status, ub, "carpeta"); created = ub.json;
  }
  return { id: created?.id ?? "", nombre: created?.name ?? name, enlace: created?.webViewLink ?? "", bytes: bytes.length };
}
/** Verificación inocua de la cuenta: pedir el token (no toca ninguna planilla ni carpeta). */
export async function googleTest(g: GCtx): Promise<string> { await googleToken(g, SCOPE_SHEETS, true); return `Conectada como ${g.email}. Recuerda compartir las planillas y carpetas con ese correo.`; }
