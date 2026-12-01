import { strict as a } from "node:assert";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import { autorizarTikTok, refrescarTikTok } from "../src/runner/tiktokOAuth";

class FakeLoopback extends EventEmitter {
  port = 45871;
  handler: (req: { method?: string; url?: string }, res: any) => void;
  closed = false;
  constructor(handler: (req: { method?: string; url?: string }, res: any) => void) { super(); this.handler = handler; }
  listen(_port: number, host: string, callback: () => void) { a.equal(host, "127.0.0.1"); callback(); return this; }
  address() { return { port: this.port }; }
  close() { this.closed = true; return this; }
  closeAllConnections() { /* no real sockets */ }
  receive(url: string) {
    const response = { status: 0, body: "", writeHead: (status: number) => { response.status = status; return response; }, end: (body = "") => { response.body = body; } };
    this.handler({ method: "GET", url }, response);
    return response;
  }
}

test("OAuth desktop usa PKCE SHA-256 hex, verifica state, canjea y prueba identidad", async () => {
  let server: FakeLoopback | undefined, authUrl = "", tokenForm: URLSearchParams | undefined, identityAuthorization = "";
  const calls: string[] = [];
  const result = await autorizarTikTok("client-key", "secret-value", async url => {
    authUrl = url;
    const auth = new URL(url), redirect = auth.searchParams.get("redirect_uri")!;
    a.equal(redirect, "http://127.0.0.1:45871/oauth/tiktok");
    const query = new URL(redirect); query.searchParams.set("state", auth.searchParams.get("state")!); query.searchParams.set("code", "auth-code");
    a.equal(server!.receive(query.pathname + query.search).status, 200);
    return true;
  }, {
    randomBytes: size => Buffer.alloc(size, size === 32 ? 7 : 9),
    createServer: callback => (server = new FakeLoopback(callback)), now: () => 123_000,
    request: async (input, init) => {
      const url = String(input); calls.push(url);
      if (url.includes("/v2/oauth/token/")) {
        tokenForm = new URLSearchParams(String(init?.body));
        return new Response(JSON.stringify({ access_token: "access-SECRET", refresh_token: "refresh-SECRET", expires_in: 7200, refresh_expires_in: 15552000, open_id: "open-42", scope: "user.info.basic,video.publish", token_type: "Bearer" }), { status: 200 });
      }
      identityAuthorization = new Headers(init?.headers).get("authorization") ?? "";
      if (url.includes("/v2/user/info/")) return new Response(JSON.stringify({ data: { user: { open_id: "open-42", display_name: "Homura" } }, error: { code: "ok" } }), { status: 200 });
      a.equal(url, "https://open.tiktokapis.com/v2/post/publish/creator_info/query/");
      a.equal(init?.method, "POST"); a.equal(init?.body, "{}");
      return new Response(JSON.stringify({ data: { creator_username: "tucanal_1", creator_nickname: "TuCanal", privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } }), { status: 200 });
    },
  });
  const auth = new URL(authUrl);
  const verifier = Buffer.alloc(48, 9).toString("base64url");
  a.equal(auth.origin + auth.pathname, "https://www.tiktok.com/v2/auth/authorize/");
  a.equal(auth.searchParams.get("scope"), "user.info.basic,video.publish");
  a.equal(auth.searchParams.get("code_challenge_method"), "S256");
  a.equal(auth.searchParams.get("code_challenge"), createHash("sha256").update(verifier).digest("hex"));
  a.equal(auth.searchParams.get("state"), Buffer.alloc(32, 7).toString("hex"));
  a.equal(tokenForm?.get("client_key"), "client-key"); a.equal(tokenForm?.get("client_secret"), "secret-value");
  a.equal(tokenForm?.get("code"), "auth-code"); a.equal(tokenForm?.get("code_verifier"), verifier);
  a.equal(identityAuthorization, "Bearer access-SECRET");
  a.deepEqual(calls, ["https://open.tiktokapis.com/v2/oauth/token/", "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url", "https://open.tiktokapis.com/v2/post/publish/creator_info/query/"]);
  a.deepEqual(result, { accessToken: "access-SECRET", refreshToken: "refresh-SECRET", expiresAt: 7_323_000, refreshExpiresAt: 15_552_123_000, openId: "open-42", username: "tucanal_1", displayName: "TuCanal" });
  a.equal(server?.closed, true);
});

test("callback no acepta state alterado ni canjea el código", async () => {
  let server: FakeLoopback | undefined, requestCount = 0;
  await a.rejects(autorizarTikTok("client-key", "secret", async url => {
    const auth = new URL(url), callback = new URL(auth.searchParams.get("redirect_uri")!);
    callback.searchParams.set("state", "forged-state"); callback.searchParams.set("code", "stolen-code");
    a.equal(server!.receive(callback.pathname + callback.search).status, 400);
    return true;
  }, { timeoutMs: 15, randomBytes: size => Buffer.alloc(size, 1), createServer: callback => (server = new FakeLoopback(callback)), request: async () => { requestCount++; return new Response("{}", { status: 200 }); } }), /no respondió a tiempo/);
  a.equal(requestCount, 0); a.equal(server?.closed, true);
});

test("refresh usa grant oficial y devuelve el token rotado con expiraciones", async () => {
  let form: URLSearchParams | undefined;
  const token = await refrescarTikTok("key", "secret", "old-refresh", async (url, init) => {
    a.equal(String(url), "https://open.tiktokapis.com/v2/oauth/token/");
    form = new URLSearchParams(String(init?.body));
    return new Response(JSON.stringify({ access_token: "new-access", refresh_token: "rotated-refresh", expires_in: 7200, refresh_expires_in: 15552000, open_id: "open-42", scope: "video.publish", token_type: "Bearer" }), { status: 200 });
  }, 1_000);
  a.equal(form?.get("grant_type"), "refresh_token"); a.equal(form?.get("refresh_token"), "old-refresh");
  a.equal(token.accessToken, "new-access"); a.equal(token.refreshToken, "rotated-refresh");
  a.equal(token.expiresAt, 7_201_000); a.equal(token.refreshExpiresAt, 15_552_001_000);
});
