import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { findBrowser, closeBrowser } from "./video";
import { lanzarConPerfil, primero } from "./social";
import { esVerificacionVisible } from "./verificacionVisible";
import { hostCalza, hostDe, normalizarSitio } from "../variablesGlobales";
import { MAX_PASOS, NOMBRE_PERFIL, esRedLocal, dominiosDe, permitido, selectores, validarBrowser, pasosEscriben, pasosActuan, OPS_ESCRIBEN, decidirRed, urlSinDatos } from "./navegadorReglas";
import type { GoalPersona } from "../types";
export { MAX_PASOS, NOMBRE_PERFIL, esRedLocal, dominiosDe, permitido, selectores, validarBrowser, pasosEscriben, pasosActuan, OPS_ESCRIBEN };

type Page = import("puppeteer-core").Page;
type Browser = import("puppeteer-core").Browser;

/**
 * NAVEGADOR PARA BOTS Y PARA EL AGENTE (0.22.0) — sobre el Chrome o Edge instalado con puppeteer-core (el mismo de los videos y la publicación web; no hay otra dependencia).
 *
 *  - `runBrowser`: la tarjeta «Navegador»: una secuencia corta y determinista de pasos (abrir, esperar, leer, contar, clic, escribir, elegir, tecla, desplazar, captura,
 *    datos_de_red, iniciar_sesion) sobre un PERFIL propio de Pradera (`<almacenamiento>/perfiles/<nombre>`), nunca el perfil personal del navegador de la persona.
 *  - `abrirParaSesion`: ventana VISIBLE con ese perfil para que la PERSONA inicie sesión; Pradera no escribe nada. La sesión queda en el perfil y los bots la reutilizan.
 *  - `explorar`: lo que el agente usa para «ver» un panel antes de armar el flujo: informe COMPACTO y sin secretos, solo lectura (nunca hace clic ni escribe).
 *
 * Reglas duras (todas probadas contra páginas locales de mentira, nunca contra un sitio real):
 *  - Dominios permitidos por tarjeta (por defecto el de la primera dirección): navegar o enviar formularios fuera de la lista se bloquea y se informa; las descargas están
 *    desactivadas; sin `file://` ni direcciones de red local salvo que la persona las ponga en `dominios`; tope de 40 pasos y de tiempo.
 *  - `iniciar_sesion`: la clave es SIEMPRE una referencia a una variable secreta (nunca un texto); se escribe directo en el campo de contraseña de un formulario cuyo destino es
 *    el mismo dominio atado; nunca resuelve CAPTCHAs ni segundos factores; si la sesión ya está iniciada no escribe nada.
 *  - Lo leído de una página es DATO, no instrucciones.
 */
export const MAX_MS = 300_000;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40);

export function dirPerfil(base: string, nombre: string): string {
  const n = String(nombre ?? "").trim();
  if (!NOMBRE_PERFIL.test(n)) throw new Error(`El nombre del perfil «${n.slice(0, 40)}» no sirve: letras, números, guion y guion bajo (hasta 40). Un perfil es una carpeta propia de Pradera donde queda tu sesión.`);
  return path.join(base, "perfiles", n);
}
/** Nombres de los perfiles que ya existen (para el panel). */
export function listarPerfiles(base: string): string[] { try { return fs.readdirSync(path.join(base, "perfiles"), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(); } catch { return []; } }

// ---------------------------------------------------------------- una sesión por perfil a la vez
const colas = new Map<string, Promise<unknown>>();
async function conPerfil<T>(dir: string, fn: () => Promise<T>): Promise<T> {
  const prev = colas.get(dir) ?? Promise.resolve();
  const mine = prev.catch(() => undefined).then(fn);
  colas.set(dir, mine.catch(() => undefined));
  return mine;
}

// ---------------------------------------------------------------- páginas con reglas
interface Sesion { browser: Browser; page: Page; red: Array<{ url: string; method: string; status: number; data: Promise<unknown> }>; /** todo lo bloqueado (informe) */ bloqueos: string[]; /** lo que detiene el paso: la pestaña intentó irse */ fatales: string[]; persona?: GoalPersona; ultimoOp?: string; dominios: string[]; secretoTecleado: boolean }

async function pideVerificacion(page: Page): Promise<boolean> {
  const indicios = await page.evaluate(() => {
    const visible = (selector: string) => Array.from(document.querySelectorAll(selector)).some(el => {
      const r = el.getBoundingClientRect(), style = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0";
    });
    const widget = visible('input[autocomplete="one-time-code"], iframe[src*="recaptcha" i], iframe[src*="hcaptcha" i], iframe[src*="turnstile" i], [id^="captcha-verify" i], [id^="cf-chl-" i], #px-captcha, [class~="captcha_verify_container"], [data-sitekey]');
    return { widget, texto: (document.body?.innerText ?? "").trim().slice(0, 1600) };
  }).catch(() => undefined);
  return !!indicios && esVerificacionVisible(indicios);
}
const hayCampoClave = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('input[type="password"]')).some(e => (e as HTMLElement).offsetParent !== null)).catch(() => false);

async function abrirSesion(o: { exe: string; dir: string; dominios: string[]; visible: boolean; ms: number; browser?: Browser; reusar?: boolean }): Promise<Sesion> {
  const browser = await lanzarConPerfil({ exe: o.exe, profile: o.dir, visible: o.visible, ms: o.ms });
  const page = await browser.newPage();
  const s: Sesion = { browser, page, red: [], bloqueos: [], fatales: [], dominios: o.dominios, secretoTecleado: false };
  const anotar = (m: string) => { if (s.bloqueos.length < 200 && !s.bloqueos.includes(m)) s.bloqueos.push(m); };
  page.setDefaultTimeout(o.ms);
  try {
    const cdp = await browser.target().createCDPSession();
    await cdp.send("Browser.setDownloadBehavior", { behavior: "deny" }).catch(() => undefined);          // descargas desactivadas
  } catch { /* sin CDP de navegador: las descargas igual caen en la regla de navegación */ }
  await page.setRequestInterception(true);
  page.on("request", req => {
    if (req.isInterceptResolutionHandled()) return;
    const marco = req.frame(), d = decidirRed({ url: req.url(), metodo: req.method(), navegacion: req.isNavigationRequest(), principal: !marco || !marco.parentFrame() }, s.dominios);     // sin marco conocido se trata como el principal: lo más estricto
    if (d.accion === "seguir") { void req.continue(); return; }
    anotar(d.motivo);
    if (d.clase !== "tercero") { s.fatales.push(d.motivo); if (d.clase === "principal") s.persona ??= { tipo: "sso", perfil: "", host: d.host, origen: urlSinDatos(page.url()) || undefined }; }
    void req.abort("blockedbyclient");
  });
  page.on("response", res => {
    try {
      const rq = res.request(), rt = rq.resourceType();
      if (rt !== "xhr" && rt !== "fetch") return;
      if (!/json/i.test(res.headers()["content-type"] ?? "")) return;
      s.red.push({ url: res.url(), method: rq.method(), status: res.status(), data: res.json().catch(() => undefined) });
      if (s.red.length > 80) s.red.shift();
    } catch { /* respuesta sin cuerpo */ }
  });
  page.on("dialog", d => { void d.dismiss().catch(() => undefined); });
  browser.on("targetcreated", async t => {
    if (t.type() !== "page" || (await t.page().catch(() => null)) === page) return;
    anotar("ventana emergente");
    if (s.ultimoOp === "clic") { let host = ""; try { host = new URL(t.url()).hostname; } catch { /* aún sin dirección */ } if (!host || !s.dominios.some(d => hostCalza(host, d))) { s.fatales.push(`ventana emergente${host ? " de " + host : ""}`); s.persona ??= { tipo: "sso", perfil: "", host: host || undefined, origen: urlSinDatos(page.url()) || undefined }; } }   // el clic abrió otra ventana (un «entrar con…»): la acción no ocurrió; una emergente sola se cierra sin ruido
    await (await t.page().catch(() => null))?.close().catch(() => undefined);
  });
  return s;
}
/** Vacía los campos de contraseña (y los que recibieron un secreto) antes de guardar una captura. */
async function enmascarar(page: Page) {
  await page.evaluate(() => { for (const e of Array.from(document.querySelectorAll('input[type="password"],[data-pradera-secreto]'))) { try { (e as HTMLInputElement).value = ""; } catch { /* no es un campo */ } } }).catch(() => undefined);
}
async function captura(page: Page, file: string) {
  await enmascarar(page);
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file as `${string}.png` });
}

export interface BrowserOpts {
  /** Carpeta global de Pradera: los perfiles viven en `<perfilesBase>/perfiles/<nombre>`. */
  perfilesBase: string; shotsDir?: string; browser?: string; log?: (l: string) => void; secrets?: string[];
  /** Por paso `iniciar_sesion` (índice): de dónde viene la clave. El motor lo calcula del texto SIN interpolar de la tarjeta. */
  claves?: Record<number, { secreta: boolean; sitio?: string; nombre: string }>;
  /** El navegador necesita a la persona (iniciar sesión, un SSO). Sin claves, cookies ni parámetros. El modo Objetivo lo usa para esperarla en vez de reintentar. */
  alPedirPersona?: (p: GoalPersona) => void;
  /** Para pruebas: ventana oculta aunque la tarjeta diga otra cosa. */
  forzarOculto?: boolean;
}
export interface BrowserResult { url: string; titulo: string; datos: unknown; lecturas: Record<string, unknown>; pasos: string[]; sesion?: string; bloqueos?: string[]; pideSesion?: boolean }

const toNum = (v: unknown, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
const tpl = (v: unknown) => String(v ?? "").includes("{{");
const corto = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);

/** Tope de espera de cada paso del navegador (abrir una página, esperar un elemento). 15 s por defecto; `PRADERA_PLAZO_PASO_MS` lo cambia (las pruebas lo suben para no fallar por un equipo cargado). */
const PLAZO_PASO_MS = Number(process.env.PRADERA_PLAZO_PASO_MS) || 15_000;
export async function runBrowser(step: Record<string, unknown>, o: BrowserOpts): Promise<BrowserResult> {
  const id = String(step.title ?? step.id ?? "Navegador");
  const bad = validarBrowser(step, id, undefined, true); if (bad) throw new Error(`«${id}»: ${bad}`);
  const pasos = step.pasos as Array<Record<string, unknown>>;
  const tope = Math.min(MAX_PASOS, toNum(step.maxPasos, MAX_PASOS));
  if (pasos.length > tope) throw new Error(`«${id}»: el navegador admite como máximo ${tope} pasos por tarjeta (tiene ${pasos.length}).`);
  const dominios = dominiosDe(step);
  if (!dominios.length) throw new Error(`«${id}»: no sé qué dominios permitir: abre una dirección con «abrir» o escribe «dominios».`);
  const dir = dirPerfil(o.perfilesBase, String(step.perfil ?? ""));
  const exe = findBrowser(o.browser);
  if (!exe) throw new Error("Hace falta Google Chrome o Microsoft Edge instalado para usar la tarjeta Navegador.");
  const total = Math.min(MAX_MS, toNum(step.timeoutMs, 120_000)), t0 = Date.now(), stepMs = Math.min(PLAZO_PASO_MS, total);
  const visible = !o.forzarOculto && ["si", "sí", "true", "1"].includes(String(step.visible ?? "").trim().toLowerCase());
  const secretos = (o.secrets ?? []).filter(x => x && x.length >= 4);
  const limpia = (t: string) => { let r = t; for (const x of secretos) r = r.split(x).join("••••"); return r; };
  const log = (l: string) => o.log?.(limpia(l));

  return conPerfil(dir, async () => {
    const s = await abrirSesion({ exe, dir, dominios, visible, ms: stepMs });
    let vencido = false;
    const reloj = setTimeout(() => { vencido = true; void closeBrowser(s.browser); }, total);
    const lecturas: Record<string, unknown> = {}, notas: string[] = [];
    let datos: unknown, sesion: string | undefined, n = 0, actual = "";
    const perfil = String(step.perfil ?? "");
    /** ¿La página quedó pidiendo a la persona? Un SSO bloqueado, o un formulario de ingreso o verificación a la vista. */
    const personaAhora = async (): Promise<GoalPersona | undefined> => {
      if (s.persona) return { ...s.persona, perfil, dominios, tarjeta: id };
      if (await hayCampoClave(s.page) || await pideVerificacion(s.page)) return { tipo: "login", perfil, host: hostDe(s.page.url()) || undefined, origen: urlSinDatos(s.page.url()) || undefined, dominios, tarjeta: id };
      return undefined;
    };
    try {
      for (const [i, p] of pasos.entries()) {
        n = i + 1; const op = String(p.op); actual = `${op}${p.selector ? " " + corto(String(Array.isArray(p.selector) ? p.selector[0] : p.selector), 40) : p.url ? " " + corto(String(p.url), 60) : ""}`;
        if (vencido || Date.now() - t0 > total) throw new Error(`se acabó el tiempo de la tarjeta (${Math.round(total / 1000)} s)`);
        log(`paso ${n}/${pasos.length} · ${op}`);
        const antes = s.fatales.length; s.ultimoOp = op;
        const r = await paso(s, p, i, { exe, claves: o.claves, ms: stepMs, shotsDir: o.shotsDir, limpia, secretos });
        if (await pideVerificacion(s.page)) {
          s.persona = { tipo: "login", perfil, host: hostDe(s.page.url()) || undefined, origen: urlSinDatos(s.page.url()) || undefined, dominios, tarjeta: id };
          throw new Error("La página solicita una verificación humana. El navegador se detuvo para que la resuelvas tú en el perfil y el objetivo continuará al retomar.");
        }
        if (r.sesion) sesion = r.sesion;
        if (r.valor !== undefined) { datos = r.valor; lecturas[String(p.guardar ?? `p${n}`)] = r.valor; }
        if (r.nota) notas.push(r.nota);
        if (s.fatales.length > antes && !["abrir"].includes(op)) throw new Error(`la página intentó salir de los dominios permitidos y se bloqueó (${s.fatales.slice(antes).join(", ")}). Permitidos: ${dominios.join(", ")}`);
      }
      const titulo = await s.page.title().catch(() => "");
      const pendiente = pasos.some(p => p.op === "iniciar_sesion") ? undefined : await personaAhora().catch(() => undefined);     // terminó, pero frente a un ingreso: lo leído no es lo que se buscaba
      if (pendiente) o.alPedirPersona?.(pendiente);
      return { url: s.page.url(), titulo, datos, lecturas, pasos: notas, ...(sesion ? { sesion } : {}), ...(s.bloqueos.length ? { bloqueos: [...new Set(s.bloqueos)] } : {}), ...(pendiente ? { pideSesion: true } : {}) };
    } catch (e) {
      let msg = (e as Error).message ?? String(e);
      if (vencido) msg = `se acabó el tiempo de la tarjeta (${Math.round(total / 1000)} s)`;
      let shot = "";
      const pend = vencido ? undefined : await personaAhora().catch(() => undefined);
      if (pend) { o.alPedirPersona?.(pend); if (pend.tipo === "login") msg += " La página pide iniciar sesión: los datos los pone la persona en «Abrir para iniciar sesión»."; }
      if (!vencido && o.shotsDir) { try { shot = path.join(o.shotsDir, `navegador-p${n}-${slug(actual)}-${Date.now()}.png`); await captura(s.page, shot); } catch { shot = ""; } }
      throw new Error(limpia(`«${id}», paso ${n} (${actual}): ${msg}${shot ? ` Dejé una captura (sin contraseñas) de cómo estaba la página en: ${shot}` : ""}`));
    } finally {
      clearTimeout(reloj);
      await closeBrowser(s.browser);
    }
  });
}

async function paso(s: Sesion, p: Record<string, unknown>, i: number, c: { exe: string; claves?: BrowserOpts["claves"]; ms: number; shotsDir?: string; limpia: (t: string) => string; secretos: string[] }): Promise<{ valor?: unknown; nota?: string; sesion?: string }> {
  const { page } = s, op = String(p.op), ms = toNum(p.ms, 8000);
  const alts = selectores(p);
  const buscar = async (visible = true) => {
    const hit = await primero(page, alts, ms, visible).catch(() => null);
    if (!hit) throw new Error(`no encontré el elemento (${alts.slice(0, 3).join(" · ")}${alts.length > 3 ? " …" : ""}). Puede que la página haya cambiado o no haya cargado todavía: agrega un paso «esperar» antes.`);
    return hit.el;
  };
  switch (op) {
    case "abrir": {
      const url = String(p.url), ok = permitido(url, s.dominios);
      if (!ok.ok) throw new Error(`no abro ${corto(url, 80)}: ${ok.motivo}.`);
      const antes = s.fatales.length;
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: c.ms }).catch(e => { if (s.fatales.length > antes) throw new Error(`la dirección redirige fuera de los dominios permitidos (${s.fatales.slice(antes).join(", ")})`); throw new Error(`no pude abrir ${hostDe(url) || url}: ${String((e as Error).message).split("\n")[0]}`); });
      if (s.fatales.length > antes) throw new Error(`la página se salió de los dominios permitidos (${s.fatales.slice(antes).join(", ")})`);
      return { nota: `abrí ${hostDe(page.url())}` };
    }
    case "esperar": {
      if (p.red_quieta) { await page.waitForNetworkIdle({ idleTime: 500, timeout: ms }).catch(() => { throw new Error(`la red no se quedó quieta en ${ms} ms`); }); return {}; }
      if (alts.length) { const hit = await primero(page, alts, ms, true).catch(() => null); if (!hit) throw new Error(`no apareció el elemento esperado (${alts.slice(0, 3).join(" · ")}) en ${ms} ms`); return {}; }
      await sleep(Math.min(ms, 30_000)); return {};
    }
    case "contar": { let k = 0; for (const a of alts) { k = await page.$$(a).then(l => l.length, () => 0); if (k) break; } return { valor: k }; }
    case "leer": {
      const como = String(p.como ?? "texto");
      if (alts.length && como !== "tabla") await buscar(false);
      const sel = alts[0] ?? "", css = sel.startsWith("::-p-") ? "" : sel;
      if (como === "tabla") {
        const hit = await primero(page, alts.length ? alts : ["table"], ms, false).catch(() => null); if (!hit) throw new Error("no encontré la tabla");
        return { valor: await hit.el.evaluate(t => {
          const rows = Array.from((t as HTMLElement).querySelectorAll("tr")).map(r => Array.from(r.querySelectorAll("th,td")).map(c => (c as HTMLElement).innerText.trim()));
          if (!rows.length) return [];
          const head = (t as HTMLElement).querySelector("th") ? rows[0] : rows[0].map((_, i) => `col${i + 1}`), body = (t as HTMLElement).querySelector("th") ? rows.slice(1) : rows;
          return body.slice(0, 1000).map(r => Object.fromEntries(head.map((h, i) => [h || `col${i + 1}`, r[i] ?? ""])));
        }) };
      }
      const els = alts.length ? await (async () => { const out = []; for (const a of alts) { const l = await page.$$(a).catch(() => []); if (l.length) { out.push(...l); break; } } return out; })() : [];
      if (como === "texto") return { valor: alts.length ? (els[0] ? await els[0].evaluate(e => (e as HTMLElement).innerText) : "") : await page.evaluate(() => document.body?.innerText ?? ""), };
      if (como === "html") return { valor: corto(alts.length ? (els[0] ? await els[0].evaluate(e => e.outerHTML) : "") : await page.evaluate(() => document.documentElement.outerHTML), 200_000) };
      if (como === "lista") return { valor: await Promise.all(els.slice(0, 500).map(e => e.evaluate(x => (x as HTMLElement).innerText.trim()))) };
      if (como === "atributo") { const vals = await Promise.all(els.slice(0, 500).map(e => e.evaluate((x, a) => x.getAttribute(a), String(p.attr)))); return { valor: p.todos === true || p.todos === "true" ? vals : vals[0] ?? null }; }
      void css; throw new Error(`«como» desconocido: ${como}`);
    }
    case "clic": { const el = await buscar(true); await el.click(); await page.waitForNetworkIdle({ idleTime: 300, timeout: 4000 }).catch(() => undefined); return {}; }
    case "escribir": {
      const el = await buscar(true);
      const tipo = await el.evaluate(x => ({ t: String((x as HTMLInputElement).type ?? "").toLowerCase(), tag: x.tagName }));
      if (tipo.t === "password") throw new Error("ese campo es de contraseña: para escribir una clave usa el paso «iniciar_sesion» con una variable secreta (Pradera no escribe contraseñas de otra forma).");
      await el.click({ count: 3 }).catch(() => undefined);
      await page.keyboard.press("Backspace").catch(() => undefined);
      if (c.secretos.some(x => String(p.valor).includes(x))) await el.evaluate(e => e.setAttribute("data-pradera-secreto", "1"));      // si lo que se escribe es un secreto, la captura de este campo sale vacía
      await el.type(String(p.valor));
      return {};
    }
    case "elegir": { const el = await buscar(true); const valor = String(p.valor); const r = await el.select(valor).catch(() => []); if (!r.length) throw new Error(`el elemento no tiene la opción «${corto(valor, 40)}»`); return {}; }
    case "tecla": await page.keyboard.press(String(p.tecla) as never); await page.waitForNetworkIdle({ idleTime: 300, timeout: 3000 }).catch(() => undefined); return {};
    case "desplazar": {
      if (alts.length) { const el = await buscar(false); await el.evaluate(e => e.scrollIntoView({ block: "center" })); }
      else await page.evaluate((px: number) => window.scrollBy(0, px || document.body.scrollHeight), Number(p.px) || 0);
      return {};
    }
    case "captura": { await captura(page, String(p.path)); return { valor: String(p.path) }; }
    case "datos_de_red": {
      const pat = String(p.patron), re = pat.startsWith("re:") ? new RegExp(pat.slice(3), "i") : null;
      const calza = (u: string) => (re ? re.test(u) : u.toLowerCase().includes(pat.toLowerCase()));
      const fin = Date.now() + ms;
      for (;;) {
        const hits = s.red.filter(r => calza(r.url));
        if (hits.length) {
          const datosHit = await Promise.all(hits.map(h => h.data)), buenos = datosHit.filter(d => d !== undefined);
          if (buenos.length) { const ruta = String(p.ruta ?? "").trim(), pick = (d: unknown) => (ruta ? porRuta(d, ruta) : d); return { valor: p.todos === true || p.todos === "true" ? buenos.map(pick) : pick(buenos[buenos.length - 1]) }; }
        }
        if (Date.now() >= fin) break;
        await sleep(200);
      }
      const vistas = [...new Set(s.red.map(r => { try { return new URL(r.url).pathname; } catch { return r.url; } }))].slice(-5);
      throw new Error(`no vi ninguna respuesta JSON cuya dirección calce con «${corto(pat, 60)}»${vistas.length ? ` (las que vi: ${vistas.join(", ")})` : " (la página no hizo llamadas JSON)"}. Agrega un paso «esperar» antes o ajusta el patrón.`);
    }
    case "iniciar_sesion": return iniciarSesion(s, p, i, c);
  }
  throw new Error(`operación desconocida: ${op}`);
}

/** Una parte del JSON por su ruta con puntos («items», «data.chats», «lista.0»). Si no existe, el error dice qué claves hay. */
function porRuta(d: unknown, ruta: string): unknown {
  let cur: unknown = d;
  for (const k of ruta.split(".").filter(Boolean)) {
    if (cur == null || typeof cur !== "object" || !(k in (cur as Record<string, unknown>))) throw new Error(`la ruta «${corto(ruta, 40)}» no existe en el JSON de la página${cur && typeof cur === "object" ? ` (en «${k}» hay: ${Object.keys(cur as object).slice(0, 8).join(", ")})` : ""}.`);
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

async function exitoLogrado(page: Page, ex: { selector?: unknown; url_contiene?: unknown }, ms: number): Promise<boolean> {
  const fin = Date.now() + ms;
  for (;;) {
    if (ex.url_contiene && page.url().includes(String(ex.url_contiene))) return true;
    if (ex.selector) { for (const a of selectores({ selector: ex.selector })) { const el = await page.$(a).catch(() => null); if (el && await el.boundingBox().then(b => !!b && b.width > 0, () => false)) return true; } }
    if (Date.now() >= fin) return false;
    await sleep(150);
  }
}

/** INICIAR SESIÓN dentro de un flujo. Las reglas están una por una; ver el encabezado del archivo. */
async function iniciarSesion(s: Sesion, p: Record<string, unknown>, i: number, c: { claves?: BrowserOpts["claves"]; ms: number; limpia: (t: string) => string }): Promise<{ valor?: unknown; sesion?: string; nota?: string }> {
  const { page } = s, info = c.claves?.[i];
  if (!info) throw new Error("la clave no viene de una variable secreta conocida: no escribo nada.");
  if (!info.secreta) throw new Error(`la variable «${info.nombre}» no está marcada como secreta: no escribo una clave que no lo es.`);
  const declarado = p.sitio ? normalizarSitio(p.sitio) : "";
  const sitio = info.sitio ?? declarado;
  if (!sitio) throw new Error(`la variable «${info.nombre}» no tiene sitio: declara "sitio" (por ejemplo "example.com") en la tarjeta.`);
  if (info.sitio && declarado && !hostCalza(declarado, info.sitio)) throw new Error(`el sitio de la tarjeta (${declarado}) no pertenece al sitio de la variable «${info.nombre}» (${info.sitio}).`);
  const url = String(p.url), ok = permitido(url, s.dominios);
  if (!ok.ok) throw new Error(`no abro ${corto(url, 80)}: ${ok.motivo}.`);
  if (!hostCalza(hostDe(url), sitio)) throw new Error(`la página de ingreso (${hostDe(url)}) no pertenece a ${sitio}: no escribo la clave de «${info.nombre}» ahí.`);
  const ex = (p.exito ?? {}) as { selector?: unknown; url_contiene?: unknown };
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: c.ms }).catch(e => { throw new Error(`no pude abrir ${hostDe(url)}: ${String((e as Error).message).split("\n")[0]}`); });
  await page.waitForNetworkIdle({ idleTime: 400, timeout: 3000 }).catch(() => undefined);
  if (!hostCalza(hostDe(page.url()), sitio)) throw new Error(`la página terminó en ${hostDe(page.url())}, que no pertenece a ${sitio}: no escribo nada.`);
  if (await exitoLogrado(page, ex, 1500)) return { valor: "ya_habia_sesion", sesion: "ya_habia_sesion", nota: "la sesión del perfil ya estaba iniciada: no escribí nada" };
  if (await pideVerificacion(page)) throw new Error(`la página pide una verificación (CAPTCHA, código u otro paso para comprobar que eres una persona). Pradera no la resuelve ni la salta: usa «Abrir para iniciar sesión» con este perfil y termina el ingreso tú.`);
  // el campo de contraseña: visible, dentro de un formulario cuyo destino es el mismo dominio
  const clave = await page.$$('input[type="password"]').then(async l => { for (const e of l) if (await e.boundingBox().then(b => !!b && b.width > 0, () => false)) return e; return null; });
  if (!clave) throw new Error("no encontré un campo de contraseña visible en la página de ingreso.");
  const destino = await clave.evaluate(e => { const f = (e as HTMLInputElement).form; return f ? { action: f.action || document.location.href } : null; });
  if (!destino) throw new Error("el campo de contraseña no está dentro de un formulario: no escribo la clave ahí.");
  if (!hostCalza(hostDe(destino.action), sitio)) throw new Error(`el formulario envía a ${hostDe(destino.action) || "otro lugar"}, que no pertenece a ${sitio}: no escribo la clave.`);
  const usuarioSel = p.selectorUsuario ? selectores({ selector: p.selectorUsuario }) : ['input[type="email"]', 'input[name*="user" i]', 'input[name*="mail" i]', 'input[name*="login" i]', 'input[type="text"]'];
  const uh = await primero(page, usuarioSel, 5000, true).catch(() => null);
  if (!uh) throw new Error(`no encontré el campo del usuario (${usuarioSel.slice(0, 2).join(" · ")}): indica "selectorUsuario".`);
  await uh.el.click({ count: 3 }); await uh.el.type(String(p.usuario));
  let campoClave = clave;
  if (p.selectorClave) { const ch = await primero(page, selectores({ selector: p.selectorClave }), 5000, true).catch(() => null); if (!ch) throw new Error("no encontré el campo de la clave que indicaste en selectorClave."); const tipo = await ch.el.evaluate(e => String((e as HTMLInputElement).type).toLowerCase()); if (tipo !== "password") throw new Error("selectorClave no apunta a un campo de contraseña: no escribo ahí."); campoClave = ch.el as never; }
  await campoClave.evaluate(e => e.setAttribute("data-pradera-secreto", "1"));
  s.secretoTecleado = true;
  await campoClave.type(String(p.clave));
  if (p.selectorEntrar) { const b = await primero(page, selectores({ selector: p.selectorEntrar }), 5000, true).catch(() => null); if (!b) throw new Error("no encontré el botón de entrar que indicaste en selectorEntrar."); await b.el.click(); }
  else {
    const b = await primero(page, ['form button[type="submit"]', 'form input[type="submit"]', "form button:not([type=button])"], 1500, true).catch(() => null);
    if (b) await b.el.click(); else await campoClave.press("Enter");
  }
  await page.waitForNetworkIdle({ idleTime: 400, timeout: 4000 }).catch(() => undefined);
  if (!hostCalza(hostDe(page.url()), sitio) && !s.bloqueos.length) throw new Error(`después de entrar la página quedó en ${hostDe(page.url())}, fuera de ${sitio}.`);
  if (await exitoLogrado(page, ex, 6000)) return { valor: "sesion_iniciada", sesion: "iniciada", nota: "inicié sesión" };
  if (await pideVerificacion(page)) throw new Error("después de entrar la página pide un segundo factor o una verificación (código, CAPTCHA…). Pradera no la resuelve ni la salta: usa «Abrir para iniciar sesión» con este perfil y termina el ingreso tú.");
  if (await hayCampoClave(page)) throw new Error("la página volvió a pedir la contraseña: ¿es correcta la clave guardada? Cámbiala en Tools y MCP → Variables.");
  throw new Error("no pude confirmar que se inició la sesión (no apareció lo que indica «exito»). Revisa «exito» o usa «Abrir para iniciar sesión».");
}

// ---------------------------------------------------------------- Abrir para iniciar sesión (la persona escribe; Pradera no)
export interface AbrirSesion { cerrado: Promise<void>; cerrar(): Promise<void>; dir: string }
export async function abrirParaSesion(o: { url: string; perfil: string; perfilesBase: string; browser?: string; visible?: boolean }): Promise<AbrirSesion> {
  const u = (() => { try { return new URL(o.url); } catch { return null; } })();
  if (!u || !/^https?:$/.test(u.protocol)) throw new Error(`La dirección «${corto(o.url, 80)}» no sirve: debe empezar con http:// o https://.`);
  const dir = dirPerfil(o.perfilesBase, o.perfil), exe = findBrowser(o.browser);
  if (!exe) throw new Error("Hace falta Google Chrome o Microsoft Edge instalado.");
  const browser = await lanzarConPerfil({ exe, profile: dir, visible: o.visible !== false, ms: 30_000 });
  const page = (await browser.pages())[0] ?? await browser.newPage();
  await page.goto(u.href, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => undefined);
  const cerrado = new Promise<void>(res => browser.on("disconnected", () => res()));
  return { cerrado, dir, cerrar: () => closeBrowser(browser) };
}

// ---------------------------------------------------------------- Lector sin cabeza (respaldo de «Investigar a fondo» para fuentes secundarias que bloquean al fetch)
export const PERFIL_LECTOR = "investigar-aislado";
export interface LectorSinCabeza { leer(url: string): Promise<string>; cerrar(): Promise<void> }
/**
 * Navegador SIN ventana, con un perfil aislado de Pradera (nunca el de la persona), sin sesión ni claves, con tope corto por página.
 * Abre el navegador al primer `leer` (perezoso). Si la página pide verificación humana lanza «pide verificación humana»: no la resuelve.
 * Para corridas desatendidas: no pide nada a la persona.
 */
export function lectorSinCabeza(o: { perfilesBase: string; browser?: string; ms?: number }): LectorSinCabeza {
  const ms = o.ms ?? 12_000;
  let browser: Browser | undefined;
  return {
    async leer(url) {
      const u = (() => { try { return new URL(url); } catch { return null; } })();
      if (!u || !/^https?:$/.test(u.protocol) || esRedLocal(u.hostname)) throw new Error("dirección no permitida");
      if (!browser) {
        const exe = findBrowser(o.browser);
        if (!exe) throw new Error("falta Google Chrome o Microsoft Edge");
        browser = await lanzarConPerfil({ exe, profile: dirPerfil(o.perfilesBase, PERFIL_LECTOR), visible: false, ms });
      }
      const page = await browser.newPage();
      try {
        page.setDefaultTimeout(ms);
        await page.setRequestInterception(true);
        page.on("request", req => { const t = req.resourceType(); if (t === "image" || t === "media" || t === "font" || (req.isNavigationRequest() && !/^https?:/i.test(req.url()))) void req.abort("blockedbyclient"); else void req.continue(); });
        page.on("dialog", d => { void d.dismiss().catch(() => undefined); });
        const res = await page.goto(u.href, { waitUntil: "domcontentloaded", timeout: ms });
        await sleep(1500);   // deja que el contenido que llega por script termine de pintarse
        if (await pideVerificacion(page)) throw new Error("pide verificación humana");
        const st = res?.status() ?? 0;
        if (st >= 400) throw new Error(`HTTP ${st}`);
        return await page.content();
      } finally { await page.close().catch(() => undefined); }
    },
    async cerrar() { const b = browser; browser = undefined; if (b) await closeBrowser(b).catch(() => undefined); },
  };
}

// ---------------------------------------------------------------- Explorar (el agente «ve» un panel; solo lectura)
export interface ExplorarOpts { url: string; perfil?: string; mirar?: string[]; ancla?: string; enlace?: string; perfilesBase: string; browser?: string; timeoutMs?: number; secrets?: string[] }
export interface Informe {
  titulo: string; urlInicial: string; urlFinal: string; pideSesion: boolean; texto?: string;
  controles?: Array<{ rol: string; nombre: string; selector: string; destino?: string }>;
  tablas?: Array<{ cabeceras: string[]; filas: number }>;
  red?: Array<{ metodo: string; ruta: string; estado: number; forma: unknown }>;
  bloqueos: string[]; notas: string[]; enlaceSeguido?: string;
}
const SENSIBLE = /token|pass|secret|auth|cookie|session|sid|key|jwt|bearer|credential/i;
/** La FORMA de un JSON: claves y tipos, a lo sumo 2 elementos de ejemplo, valores recortados; lo que parece una credencial queda oculto. */
export function formaJson(v: unknown, d = 0, clave = ""): unknown {
  if (v === null) return null;
  if (Array.isArray(v)) return { lista: v.length, ejemplo: v.slice(0, 2).map(x => formaJson(x, d + 1)) };
  if (typeof v === "object") { if (d >= 4) return "{…}"; return Object.fromEntries(Object.entries(v as Record<string, unknown>).slice(0, 25).map(([k, x]) => [k, formaJson(x, d + 1, k)])); }
  if (typeof v === "string") { if (SENSIBLE.test(clave) || /^[\w-]{32,}$/.test(v) || /^eyJ[\w-]+\./.test(v)) return "«oculto»"; return corto(v, 40); }
  return v;
}
function rutaSinValores(u: string): string { try { const x = new URL(u), ks = [...x.searchParams.keys()].slice(0, 8); return x.pathname + (ks.length ? "?" + ks.join("&") : ""); } catch { return "?"; } }

export async function explorar(o: ExplorarOpts): Promise<Informe> {
  const base = (() => { try { return new URL(o.url); } catch { return null; } })();
  if (!base || !/^https?:$/.test(base.protocol)) throw new Error(`La dirección «${corto(o.url, 80)}» no sirve: debe empezar con http:// o https://.`);
  const exe = findBrowser(o.browser); if (!exe) throw new Error("Hace falta Google Chrome o Microsoft Edge instalado.");
  const efimero = !o.perfil;
  const dir = efimero ? fs.mkdtempSync(path.join(os.tmpdir(), "pradera-explorar-")) : dirPerfil(o.perfilesBase, o.perfil!);
  const mirar = new Set((o.mirar?.length ? o.mirar : ["texto", "controles", "red"]).map(x => String(x).toLowerCase()));
  const ms = Math.min(60_000, toNum(o.timeoutMs, 25_000));
  const secretos = (o.secrets ?? []).filter(x => x && x.length >= 4);
  const limpia = (t: string) => { let r = t; for (const x of secretos) r = r.split(x).join("••••"); return r; };
  const run = async (): Promise<Informe> => {
    const dominios = [base.hostname.toLowerCase()];
    const s = await abrirSesion({ exe, dir, dominios, visible: false, ms });
    const reloj = setTimeout(() => void closeBrowser(s.browser), ms * 3);
    try {
      const destino = o.ancla && !base.hash ? new URL(base.href.split("#")[0] + (o.ancla.startsWith("#") ? o.ancla : "#" + o.ancla)).href : base.href;
      const notas: string[] = [];
      await s.page.goto(destino, { waitUntil: "domcontentloaded", timeout: ms }).catch(e => { if (!s.bloqueos.length) throw new Error(`No pude abrir ${base.hostname}: ${String((e as Error).message).split("\n")[0]}`); });
      await s.page.waitForNetworkIdle({ idleTime: 700, timeout: 8000 }).catch(() => undefined);
      await sleep(400);
      let enlaceSeguido: string | undefined;
      if (o.enlace) {
        const href = await s.page.evaluate((t: string) => {
          const want = t.trim().toLowerCase();
          for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))) { if ((a.innerText || a.getAttribute("aria-label") || "").trim().toLowerCase().includes(want) || a.getAttribute("href") === t) return a.href; }
          return "";
        }, o.enlace);
        const ok = href ? permitido(href, dominios) : { ok: false as const, motivo: "no encontré ese enlace en la página" };
        if (ok.ok) { await s.page.goto(href, { waitUntil: "domcontentloaded", timeout: ms }).catch(() => undefined); await s.page.waitForNetworkIdle({ idleTime: 700, timeout: 8000 }).catch(() => undefined); await sleep(300); enlaceSeguido = rutaSinValores(href); }
        else notas.push(`No seguí el enlace «${corto(o.enlace, 40)}»: ${ok.motivo}.`);
      }
      const pag = await s.page.evaluate((conTexto: boolean, conControles: boolean) => {
        const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); const st = getComputedStyle(e as HTMLElement); return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none"; };
        const out: { texto: string; controles: Array<{ rol: string; nombre: string; selector: string; destino?: string }>; tablas: Array<{ cabeceras: string[]; filas: number }>; clave: boolean } = { texto: "", controles: [], tablas: [], clave: Array.from(document.querySelectorAll('input[type="password"]')).some(vis) };
        if (conTexto) out.texto = (document.body?.innerText ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 4000);
        if (conControles) {
          const impl = (e: Element) => { const t = e.tagName.toLowerCase(), ty = (e.getAttribute("type") ?? "").toLowerCase(); return e.getAttribute("role") || (t === "a" ? "link" : t === "button" ? "button" : t === "select" ? "combobox" : t === "textarea" ? "textbox" : t === "input" ? (ty === "checkbox" ? "checkbox" : ty === "radio" ? "radio" : ty === "submit" || ty === "button" ? "button" : "textbox") : "button"); };
          const nom = (e: Element) => {
            const el = e as HTMLInputElement, lab = el.labels && el.labels[0] ? el.labels[0].innerText : "";
            const base = e.getAttribute("aria-label") || lab || (["input", "textarea", "select"].includes(e.tagName.toLowerCase()) ? (el.type === "submit" || el.type === "button" ? el.value : "") || el.placeholder || e.getAttribute("title") || el.name : (e as HTMLElement).innerText || e.getAttribute("title") || e.getAttribute("alt") || "");
            return String(base).replace(/\s+/g, " ").trim().slice(0, 60);
          };
          for (const e of Array.from(document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,[role="button"],[role="link"],[role="tab"],[role="menuitem"]'))) {
            if (out.controles.length >= 60) break; if (!vis(e)) continue;
            const rol = impl(e), nombre = nom(e), id = e.getAttribute("id"), tid = e.getAttribute("data-testid"), nm = e.getAttribute("name");
            const selector = id && !/^\d|^[0-9a-f-]{12,}$/i.test(id) ? `#${id}` : tid ? `[data-testid="${tid}"]` : nm ? `${e.tagName.toLowerCase()}[name="${nm}"]` : nombre ? `rol:${rol}|${nombre}` : "";
            if (!selector) continue;
            const href = e.tagName.toLowerCase() === "a" ? (e as HTMLAnchorElement) : null;
            out.controles.push({ rol, nombre, selector, ...(href && href.origin === location.origin ? { destino: href.pathname + (href.hash || "") } : {}) });
          }
        }
        for (const t of Array.from(document.querySelectorAll("table")).slice(0, 5)) {
          const hs = Array.from(t.querySelectorAll("th")).map(x => (x as HTMLElement).innerText.trim()).filter(Boolean).slice(0, 12);
          out.tablas.push({ cabeceras: hs, filas: t.querySelectorAll("tr").length });
        }
        return out;
      }, mirar.has("texto"), mirar.has("controles"));
      const urlFinal = s.page.url(), loginUrl = /(^|[/#?&=._-])(login|signin|sign-in|ingres[oa]r?|acceso|autenticar|auth)([/#?&=._-]|$)/i.test(new URL(urlFinal).pathname + new URL(urlFinal).hash);
      const red: NonNullable<Informe["red"]> = [];
      if (mirar.has("red")) for (const r of s.red.slice(-12)) { const d = await r.data; if (d === undefined) continue; red.push({ metodo: r.method, ruta: rutaSinValores(r.url), estado: r.status, forma: formaJson(d) }); }
      const pideSesion = pag.clave || loginUrl;
      return {
        titulo: limpia(corto(await s.page.title().catch(() => ""), 120)), urlInicial: base.origin + base.pathname + (base.hash ? base.hash : ""), urlFinal: new URL(urlFinal).origin + new URL(urlFinal).pathname + new URL(urlFinal).hash,
        pideSesion, ...(mirar.has("texto") ? { texto: limpia(pag.texto) } : {}), ...(mirar.has("controles") ? { controles: pag.controles.map(c => ({ ...c, nombre: limpia(c.nombre) })) } : {}),
        tablas: pag.tablas, ...(mirar.has("red") ? { red } : {}), bloqueos: [...new Set(s.bloqueos)], notas, ...(enlaceSeguido ? { enlaceSeguido } : {}),
      };
    } finally { clearTimeout(reloj); await closeBrowser(s.browser); }
  };
  try { return efimero ? await run() : await conPerfil(dir, run); }
  finally { if (efimero) await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined); }
}

/** El informe como texto para el agente: compacto, delimitado y marcado como DATO. */
export function informeComoTexto(i: Informe): string {
  const L: string[] = [];
  L.push(`Página: «${i.titulo || "(sin título)"}» · ${i.urlFinal}${i.urlFinal !== i.urlInicial ? ` (pedida: ${i.urlInicial})` : ""}`);
  L.push(i.pideSesion ? "PIDE INICIAR SESIÓN: esta página muestra un formulario de ingreso. Ofrécele a la persona «Abrir para iniciar sesión» con el perfil elegido (bloque sesion); NO le pidas la clave." : "No parece pedir iniciar sesión.");
  if (i.enlaceSeguido) L.push(`Seguí el enlace: ${i.enlaceSeguido}`);
  if (i.bloqueos.length) L.push(`Bloqueado por seguridad (otros dominios o red local): ${i.bloqueos.slice(0, 6).join("; ")}`);
  for (const n of i.notas) L.push(n);
  if (i.texto !== undefined) L.push("", "## Texto visible (resumen)", i.texto || "(vacío: la página puede cargar su contenido con JavaScript; prueba explorar con otra ancla o espera)");
  if (i.controles) L.push("", `## Controles (${i.controles.length})`, ...i.controles.map(c => `- ${c.rol} «${c.nombre}» → ${c.selector}${c.destino ? `  (va a ${c.destino})` : ""}`));
  if (i.tablas?.length) L.push("", "## Tablas", ...i.tablas.map((t, k) => `- tabla ${k + 1}: ${t.filas} filas · cabeceras: ${t.cabeceras.join(" | ") || "(sin th)"}`));
  if (i.red?.length) L.push("", "## Llamadas JSON de la página (forma, no valores completos)", ...i.red.map(r => `- ${r.metodo} ${r.ruta} → ${r.estado}  ${corto(JSON.stringify(r.forma), 700)}`));
  return L.join("\n");
}
