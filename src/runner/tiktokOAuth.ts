import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const USER_URL = "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url";
const SCOPES = "user.info.basic,video.publish";

type HttpRequest = (input: string | URL, init?: RequestInit) => Promise<Response>;
type CallbackRequest = { method?: string; url?: string };
interface CallbackResponse {
  writeHead(status: number, headers?: Record<string, string>): this;
  end(body?: string): void;
}
type LoopbackServer = {
  on(event: string, handler: (...args: any[]) => void): LoopbackServer;
  once(event: string, handler: (...args: any[]) => void): LoopbackServer;
  listen(port: number, host: string, callback: () => void): LoopbackServer;
  address(): string | AddressInfo | null;
  close(callback?: (error?: Error) => void): LoopbackServer;
  closeAllConnections?(): void;
};

export type TikTokOAuthEnv = {
  request?: HttpRequest;
  createServer?: (callback: (req: CallbackRequest, res: CallbackResponse) => void) => LoopbackServer;
  randomBytes?: (size: number) => Buffer;
  timeoutMs?: number;
  now?: () => number;
};

export type TikTokTokenResult = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  refreshExpiresAt: number;
  openId: string;
  username: string;
  displayName: string;
};

type TokenResponse = {
  access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number;
  open_id?: string; scope?: string; error?: string; error_description?: string;
};

function required(value: unknown, label: string): string {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(`Falta ${label} de la app de TikTok.`);
  return text;
}

function parseToken(value: unknown, now: number): TikTokTokenResult {
  const token = value as TokenResponse;
  const expires = Number(token.expires_in), refreshExpires = Number(token.refresh_expires_in);
  if (!token.access_token || !token.refresh_token || !token.open_id || !Number.isFinite(expires) || expires <= 0 || !Number.isFinite(refreshExpires) || refreshExpires <= 0) {
    throw new Error("TikTok no devolvió tokens y vigencias válidos. Revisa la autorización de la app.");
  }
  return {
    accessToken: token.access_token, refreshToken: token.refresh_token,
    expiresAt: now + expires * 1000, refreshExpiresAt: now + refreshExpires * 1000,
    openId: token.open_id, username: "", displayName: "",
  };
}

async function readJson(response: Response): Promise<Record<string, any>> {
  const json = await response.json().catch(() => null);
  if (!response.ok || !json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error(`TikTok respondió HTTP ${response.status}. Revisa la app y los permisos autorizados.`);
  }
  return json as Record<string, any>;
}

export async function autorizarTikTok(
  clientKey: string,
  clientSecret: string,
  abrir: (url: string) => PromiseLike<boolean>,
  env: TikTokOAuthEnv = {},
): Promise<TikTokTokenResult> {
  const key = required(clientKey, "el client key"), secret = required(clientSecret, "el client secret");
  const request = env.request ?? fetch, random = env.randomBytes ?? randomBytes, now = env.now?.() ?? Date.now();
  const state = random(32).toString("hex"), verifier = random(48).toString("base64url");
  const server = (env.createServer ?? (handler => createServer(handler as any) as unknown as LoopbackServer))((req, res) => {
    let url: URL;
    try { url = new URL(req.url?.startsWith("/") ? req.url : "/", "http://127.0.0.1"); }
    catch { res.writeHead(400).end("Solicitud inválida."); return; }
    const actual = Buffer.from(url.searchParams.get("state") ?? ""), expected = Buffer.from(state);
    if (req.method !== "GET" || url.pathname !== "/oauth/tiktok" || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }).end("Solicitud de autorización inválida."); return;
    }
    res.writeHead(url.searchParams.has("error") ? 400 : 200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" })
      .end(url.searchParams.has("error") ? "Autorización cancelada. Vuelve a Pradera." : "Autorización recibida. Vuelve a Pradera.");
    if (url.searchParams.has("error")) rejectCode(new Error("TikTok canceló la autorización."));
    else { const code = url.searchParams.get("code"); code ? acceptCode(code) : rejectCode(new Error("TikTok no devolvió el código de autorización.")); }
  });
  let acceptCode!: (code: string) => void, rejectCode!: (error: Error) => void;
  const codePromise = new Promise<string>((resolve, reject) => { acceptCode = resolve; rejectCode = reject; });
  void codePromise.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No pude abrir el callback local de TikTok.");
    const redirectUri = `http://127.0.0.1:${address.port}/oauth/tiktok`;
    timer = setTimeout(() => rejectCode(new Error("TikTok no respondió a tiempo. Vuelve a conectar la cuenta.")), env.timeoutMs ?? 180_000);
    const auth = new URL(AUTHORIZE_URL);
    auth.search = new URLSearchParams({
      client_key: key, response_type: "code", scope: SCOPES, redirect_uri: redirectUri, state,
      code_challenge: createHash("sha256").update(verifier).digest("hex"), code_challenge_method: "S256",
    }).toString();
    if (!await abrir(auth.toString())) throw new Error("No pude abrir TikTok para autorizar la cuenta.");
    const result = await canjearTikTok(key, secret, await codePromise, redirectUri, verifier, request, now);
    return await verificarIdentidad(result, request);
  } finally {
    if (timer) clearTimeout(timer);
    try { server.close(); server.closeAllConnections?.(); } catch { /* el callback local ya había cerrado */ }
  }
}

async function verificarIdentidad(result: TikTokTokenResult, request: HttpRequest): Promise<TikTokTokenResult> {
  const response = await request(USER_URL, {
    headers: { Authorization: `Bearer ${result.accessToken}` }, redirect: "error", signal: AbortSignal.timeout(20_000),
  });
  const user = await readJson(response), data = user.data?.user;
  if (user.error?.code && user.error.code !== "ok" || typeof data?.open_id !== "string" || data.open_id !== result.openId || typeof data.display_name !== "string") {
    throw new Error("TikTok no pudo verificar la identidad autorizada. Revisa el permiso user.info.basic.");
  }
  const creatorResponse = await request("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
    method: "POST", headers: { Authorization: `Bearer ${result.accessToken}`, "content-type": "application/json; charset=UTF-8" },
    body: "{}", redirect: "error", signal: AbortSignal.timeout(20_000),
  });
  const creator = await readJson(creatorResponse), creatorInfo = creator.data;
  if (creator.error?.code !== "ok" || typeof creatorInfo?.creator_username !== "string" || !creatorInfo.creator_username || typeof creatorInfo.creator_nickname !== "string") {
    throw new Error("TikTok no pudo verificar el perfil habilitado para publicar. Revisa el permiso video.publish.");
  }
  result.username = creatorInfo.creator_username;
  result.displayName = creatorInfo.creator_nickname || data.display_name;
  return result;
}

async function canjearTikTok(clientKey: string, clientSecret: string, code: string, redirectUri: string, verifier: string, request: HttpRequest, now: number) {
  const response = await request(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri, code_verifier: verifier }),
    redirect: "error", signal: AbortSignal.timeout(20_000) });
  return parseToken(await readJson(response), now);
}

export async function refrescarTikTok(clientKey: string, clientSecret: string, refreshToken: string, request: HttpRequest = fetch, now = Date.now()): Promise<TikTokTokenResult> {
  const response = await request(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: required(clientKey, "el client key"), client_secret: required(clientSecret, "el client secret"), grant_type: "refresh_token", refresh_token: required(refreshToken, "el refresh token") }),
    redirect: "error", signal: AbortSignal.timeout(20_000) });
  return parseToken(await readJson(response), now);
}
