import * as http from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { AddressInfo } from "node:net";

/**
 * Servidor de webhooks de Pradera: UN servidor HTTP local para toda la extensión.
 *  - Escucha SOLO en 127.0.0.1 (nunca en la red): para recibir de afuera el usuario pone su propio túnel.
 *  - Única ruta: POST /hook/<botId>/<flujoId>, con el token del bot en la cabecera `x-pradera-token` o en `?token=`.
 *  - Sin token o con token malo → 401, exista o no la ruta (no se puede usar para averiguar qué bots hay).
 *  - Responde 202 de inmediato con el id de la ejecución; el flujo corre después.
 *  - Límite de intentos: tras HOOK_MAX_FAILS tokens malos de un mismo origen dentro de HOOK_FAIL_WINDOW_MS, ese origen queda bloqueado
 *    HOOK_BLOCK_MS y recibe 429 (con Retry-After) sin que se mire siquiera su token. El bloqueo no cambia la comparación del token,
 *    que sigue siendo en tiempo constante. Origen = la dirección que se conectó; si es este mismo equipo (un túnel o proxy local),
 *    la última dirección que ese proxy anotó en x-forwarded-for / cf-connecting-ip (el cliente no puede falsearla).
 * No conoce el motor: recibe por `deps` cómo leer el token y cómo encolar la ejecución.
 */
export const HOOK_HOST = "127.0.0.1";
export const HOOK_MAX_BODY = 1024 * 1024;                 // 1 MB
export const HOOK_TOKEN_HEADER = "x-pradera-token";
export const HOOK_MAX_FAILS = 5;
export const HOOK_FAIL_WINDOW_MS = 5 * 60_000;
export const HOOK_BLOCK_MS = 10 * 60_000;
const MAX_TRACKED = 5000;
const SECRET_HEADERS = new Set([HOOK_TOKEN_HEADER, "authorization", "proxy-authorization", "cookie"]);

export interface HookRequest { body: unknown; /** el cuerpo EXACTO que llegó (texto), para verificar firmas HMAC */ raw?: string; query: Record<string, string>; headers: Record<string, string>; method: string }
export type HookResult = { status: 202; run: string } | { status: 404 | 429 | 503; error: string };
export interface HookDeps {
  /** Token guardado del bot (undefined = el bot no existe o aún no tiene). */
  token(botId: string): Promise<string | undefined>;
  /** Encola la ejecución. Solo se llama con el token ya validado. */
  accept(botId: string, flowId: string, req: HookRequest): HookResult | Promise<HookResult>;
  log(line: string): void;
}

export interface HookLimits { maxFails: number; windowMs: number; blockMs: number }
export const DEFAULT_HOOK_LIMITS: HookLimits = { maxFails: HOOK_MAX_FAILS, windowMs: HOOK_FAIL_WINDOW_MS, blockMs: HOOK_BLOCK_MS };

/**
 * Cuenta los tokens malos por origen. Memoria acotada (MAX_TRACKED orígenes; lo vencido se poda). `now` se inyecta para probar sin esperar.
 */
export class FailureLimiter {
  private map = new Map<string, { fails: number; since: number; until: number }>();
  constructor(private limits: HookLimits = DEFAULT_HOOK_LIMITS, private now: () => number = Date.now) {}
  /** Segundos que faltan para que el origen pueda volver a intentar (0 = no está bloqueado). */
  blockedFor(origin: string): number {
    const e = this.map.get(origin), t = this.now();
    if (!e || e.until <= t) return 0;
    return Math.max(1, Math.ceil((e.until - t) / 1000));
  }
  /** Anota un token malo. Devuelve true si con este fallo el origen queda bloqueado. */
  fail(origin: string): boolean {
    const t = this.now();
    let e = this.map.get(origin);
    if (!e || (e.until <= t && t - e.since > this.limits.windowMs)) { e = { fails: 0, since: t, until: 0 }; }
    if (e.until > t) return true;
    if (t - e.since > this.limits.windowMs) { e.fails = 0; e.since = t; }
    e.fails++;
    if (e.fails >= this.limits.maxFails) { e.until = t + this.limits.blockMs; e.fails = 0; e.since = t; }
    this.map.delete(origin); this.map.set(origin, e);
    if (this.map.size > MAX_TRACKED) this.prune();
    return e.until > t;
  }
  /** Un token bueno limpia los fallos sueltos de ese origen (no levanta un bloqueo vigente). */
  ok(origin: string) { const e = this.map.get(origin); if (e && e.until <= this.now()) this.map.delete(origin); }
  /** Olvida todos los fallos y bloqueos (el servidor lo hace al encenderse). */
  reset() { this.map.clear(); }
  get size() { return this.map.size; }
  private prune() {
    const t = this.now();
    for (const [k, e] of this.map) if (e.until <= t && t - e.since > this.limits.windowMs) this.map.delete(k);
    while (this.map.size > MAX_TRACKED) { const k = this.map.keys().next().value as string; this.map.delete(k); }
  }
}

/** Origen de la petición para el límite de intentos (ver el encabezado de este archivo). */
export function originOf(req: http.IncomingMessage): string {
  const peer = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "") || "desconocido";
  if (peer !== "127.0.0.1" && peer !== "::1") return peer;
  const h = (n: string) => { const v = req.headers[n]; return (Array.isArray(v) ? v.join(",") : v ?? "").split(",").map(x => x.trim()).filter(Boolean); };
  const hop = h("x-forwarded-for").pop() || h("cf-connecting-ip").pop();
  return hop ? hop.replace(/^::ffff:/, "").slice(0, 64) : peer;
}

export const newHookToken = () => randomBytes(24).toString("base64url");
/** Comparación en tiempo constante (sobre los sha-256, así el largo tampoco se filtra). */
export function sameToken(given: string | undefined, expected: string | undefined): boolean {
  const a = createHash("sha256").update(given ?? "").digest(), b = createHash("sha256").update(expected ?? randomBytes(16)).digest();
  return timingSafeEqual(a, b) && !!given && !!expected;
}
export const hookPath = (botId: string, flowId: string) => `/hook/${encodeURIComponent(botId)}/${encodeURIComponent(flowId)}`;
export const hookUrl = (port: number, botId: string, flowId: string) => `http://${HOOK_HOST}:${port}${hookPath(botId, flowId)}`;

/** Cuerpo recibido → dato: JSON si lo es (o si lo parece), formulario → objeto, lo demás texto. */
export function parseHookBody(raw: string, contentType = ""): unknown {
  const ct = contentType.toLowerCase(), t = raw.trim();
  if (!t) return ct.includes("json") ? null : "";
  if (ct.includes("json") || /^[\[{]/.test(t)) { try { return JSON.parse(t); } catch { return raw; } }
  if (ct.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(raw));
  return raw;
}

export class WebhookServer {
  private server: http.Server | undefined;
  private starting: Promise<void> | undefined;
  private _port = 0;
  private wanted = 0;
  error: string | undefined;
  readonly limiter: FailureLimiter;
  constructor(private deps: HookDeps, limits: HookLimits = DEFAULT_HOOK_LIMITS, now?: () => number) { this.limiter = new FailureLimiter(limits, now); }

  get listening() { return !!this.server?.listening; }
  /** Puerto real en el que escucha (0 si está apagado). */
  get port() { return this.listening ? this._port : 0; }

  /** Levanta el servidor en `port` (0 = uno libre) o lo deja como está si ya escucha ahí. Nunca lanza: el problema queda en `error`. */
  async start(port: number): Promise<void> {
    if (this.starting) await this.starting;
    if (this.listening && (port === this.wanted)) return;
    await this.stop();
    this.wanted = port; this.error = undefined; this.limiter.reset();
    this.starting = new Promise<void>(resolve => {
      const srv = http.createServer((req, res) => { this.handle(req, res).catch(e => { this.deps.log(`[webhook] error interno: ${e instanceof Error ? e.message : e}`); if (!res.headersSent) send(res, 500, { ok: false, error: "Error interno" }); else res.end(); }); });
      srv.requestTimeout = 30_000; srv.headersTimeout = 10_000; srv.keepAliveTimeout = 2_000; srv.maxHeadersCount = 100;
      srv.once("error", (e: NodeJS.ErrnoException) => {
        this.error = e.code === "EADDRINUSE" ? `El puerto ${port} ya lo está usando otro programa` : e.code === "EACCES" ? `Este equipo no permite usar el puerto ${port}` : e.message;
        this.deps.log(`[webhook] no se pudo abrir el puerto ${port}: ${this.error}`);
        resolve();
      });
      srv.listen(port, HOOK_HOST, () => {
        this.server = srv; this._port = (srv.address() as AddressInfo).port;
        srv.on("error", e => this.deps.log(`[webhook] ${e.message}`));
        this.deps.log(`[webhook] escuchando en http://${HOOK_HOST}:${this._port} (solo este equipo)`);
        resolve();
      });
    });
    await this.starting; this.starting = undefined;
  }

  async stop(): Promise<void> {
    const srv = this.server; this.server = undefined; this._port = 0;
    if (!srv) return;
    await new Promise<void>(r => { srv.close(() => r()); srv.closeAllConnections?.(); });
    this.deps.log("[webhook] servidor apagado (ningún bot despierto lo necesita)");
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    let url: URL;
    try { url = new URL(req.url ?? "/", `http://${HOOK_HOST}`); } catch { return send(res, 400, { ok: false, error: "Dirección inválida" }); }
    const m = /^\/hook\/([^/]+)\/([^/]+)\/?$/.exec(url.pathname);
    if (!m) { req.resume(); return send(res, 404, { ok: false, error: "Ruta inexistente. Usa POST /hook/<bot>/<flujo>" }); }
    if (req.method !== "POST") { req.resume(); return send(res, 405, { ok: false, error: "Solo se acepta POST" }, { allow: "POST" }); }
    let botId: string, flowId: string;
    try { botId = decodeURIComponent(m[1]); flowId = decodeURIComponent(m[2]); } catch { req.resume(); return send(res, 404, { ok: false, error: "Ruta inexistente" }); }

    // 0) origen bloqueado por demasiados tokens malos: 429 sin mirar el token ni el cuerpo
    const origin = originOf(req), wait = this.limiter.blockedFor(origin);
    if (wait) { req.resume(); return send(res, 429, { ok: false, error: `Demasiados intentos con un token inválido. Vuelve a intentar en ${wait} s.` }, { "retry-after": String(wait) }); }

    // 1) token ANTES de leer el cuerpo o de decir si la ruta existe
    const header = req.headers[HOOK_TOKEN_HEADER];
    const given = (Array.isArray(header) ? header[0] : header) || url.searchParams.get("token") || "";
    const expected = await this.deps.token(botId).catch(() => undefined);
    if (!sameToken(given, expected)) {
      req.resume();
      if (this.limiter.fail(origin)) this.deps.log(`[webhook] origen ${origin} bloqueado ${Math.round(this.limiter.blockedFor(origin) / 60)} min por tokens inválidos`);
      return send(res, 401, { ok: false, error: "Falta el token o no es válido" }, { "www-authenticate": 'Token realm="pradera"' });
    }
    this.limiter.ok(origin);

    // 2) cuerpo con tope de 1 MB
    const declared = Number(req.headers["content-length"]);
    if (declared > HOOK_MAX_BODY) return tooBig(req, res);
    const chunks: Buffer[] = []; let size = 0, over = false;
    await new Promise<void>((resolve, reject) => {
      req.on("data", (c: Buffer) => { if (over) return; size += c.length; if (size > HOOK_MAX_BODY) { over = true; chunks.length = 0; tooBig(req, res); resolve(); } else chunks.push(c); });
      req.on("end", resolve); req.on("error", reject); req.on("aborted", () => reject(new Error("la conexión se cortó")));
    });
    if (over) return;

    // 3) al flujo: sin el token en ninguna parte
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (!SECRET_HEADERS.has(k) && v !== undefined) headers[k] = Array.isArray(v) ? v.join(", ") : v;
    const query: Record<string, string> = {};
    for (const [k, v] of url.searchParams) if (k !== "token") query[k] = v;
    const rawText = Buffer.concat(chunks).toString("utf8");
    const body = parseHookBody(rawText, String(req.headers["content-type"] ?? ""));
    const r = await this.deps.accept(botId, flowId, { body, raw: rawText, query, headers, method: "POST" });
    if (r.status === 202) return send(res, 202, { ok: true, run: r.run });
    return send(res, r.status, { ok: false, error: r.error });
  }
}

function send(res: http.ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(text), "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra });
  res.end(text);
}
/**
 * 413: descarta lo que sigue llegando (sin guardarlo) y responde cuando quien llama termina de enviar, para que alcance a leer la respuesta
 * en vez de ver la conexión cortada. Si insiste con más de 8 MB, responde y corta.
 */
function tooBig(req: http.IncomingMessage, res: http.ServerResponse) {
  let drained = 0, sent = false;
  const reply = (cut: boolean) => {
    if (sent) return; sent = true;
    if (cut) res.once("finish", () => req.destroy());
    send(res, 413, { ok: false, error: "El cuerpo supera 1 MB" }, cut ? { connection: "close" } : {});
  };
  req.on("data", (c: Buffer) => { drained += c.length; if (drained > 8 * HOOK_MAX_BODY) reply(true); });
  req.on("end", () => reply(false));
  req.resume();
}
