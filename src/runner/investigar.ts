/**
 * Tarjeta «Investigar a fondo» (web · investigar): lee el artículo completo, clasifica sus enlaces salientes (paper, fuente primaria, otro),
 * busca noticias relacionadas y papers sin llave (Google News RSS, arXiv, API de bioRxiv) y entrega el texto de cada fuente con su enlace para citarlo.
 * Determinista y sin IA. La red, el PDF y el reloj entran por `deps` para probarlo sin red.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { scrapeHtml, looksBlocked } from "./office";

export type TipoFuente = "paper" | "primaria" | "relacionada" | "enlace";
export interface FuenteInvestigada { n: number; url: string; tipo: TipoFuente; titulo: string; dominio: string; texto: string; archivo?: string }
export interface Investigacion {
  articulo: { url: string; titulo: string; texto: string };
  fuentes: FuenteInvestigada[]; consultas: string[]; avisos: string[];
}
export interface PasoInvestigar { url: string; tema?: string; preguntas?: string; maxFuentes?: number | string; buscar?: string; pdf?: string; carpeta?: string }
/** Lector de páginas con navegador SIN cabeza (perfil aislado de Pradera, sin sesión): respaldo para fuentes secundarias que bloquean al fetch. Nunca resuelve verificaciones. */
export interface LectorHtml { leer(url: string): Promise<string>; cerrar(): Promise<void> }
export interface DepsInvestigar {
  fetch?: typeof fetch;
  /** Abre (perezoso, solo si hace falta) el lector con navegador sin cabeza. Sin esto no hay respaldo de navegador. */
  lectorNavegador?: () => Promise<LectorHtml>;
  /** HTML del artículo principal; el motor la reemplaza para pasar por el respaldo de navegador en sitios con verificación. */
  leerArticulo?: (url: string) => Promise<string>;
  pdfTexto?: (buf: Uint8Array) => Promise<string>;
  ahora?: () => number;
  log?: (s: string) => void;
}

const UA = "Mozilla/5.0 (compatible; PraderaBot/0.3)";
const TOPE_ARTICULO = 8000, TOPE_FUENTE = 6000, TOPE_TOTAL = 30_000, DESCARGA_MS = 15_000, PRESUPUESTO_MS = 90_000;
/** Una fuente con menos texto que esto es ruido (página de patrocinios, portada vacía): se descarta y sigue la próxima. Un paper (resumen/PDF) tiene umbral propio. */
const MIN_TEXTO = 500, MIN_PAPER = 40;
/** Respaldo de navegador: máximo de fuentes por corrida y espera mínima que debe quedar del presupuesto para intentarlo. */
const MAX_NAVEGADOR = 3, NAV_MIN_RESTANTE_MS = 20_000;
const esBloqueo = (e: unknown) => /HTTP (401|403|429|451)|verificaci/i.test(e instanceof Error ? e.message : String(e));

const PAPER_HOSTS = /(^|\.)(arxiv\.org|doi\.org|nature\.com|science\.org|cell\.com|biorxiv\.org|medrxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov|pubmed\.gov|openreview\.net|dl\.acm\.org|acm\.org|ieeexplore\.ieee\.org|ieee\.org|springer\.com|link\.springer\.com|sciencedirect\.com)$/i;
const SOCIAL = /(^|\.)(facebook\.com|twitter\.com|x\.com|instagram\.com|tiktok\.com|linkedin\.com|youtube\.com|youtu\.be|pinterest\.com|reddit\.com|t\.me|telegram\.me|wa\.me|whatsapp\.com|threads\.net|bsky\.app|mastodon\.social|flipboard\.com|snapchat\.com)$/i;
const ANUNCIO = /(^|\.)(doubleclick\.net|googleadservices\.com|googlesyndication\.com|adservice\.google\.com|amzn\.to|taboola\.com|outbrain\.com|adsrvr\.org|awin1\.com|shareasale\.com|impact\.com|clickbank\.net)$|[?&](aff|affiliate|affid|tag|aff_id)=|\/(ads?|affiliates?|sponsored)\//i;
const ORGS: Array<{ dom: RegExp; nombres: string[] }> = [
  { dom: /(^|\.)anthropic\.com$/i, nombres: ["anthropic", "claude"] },
  { dom: /(^|\.)openai\.com$/i, nombres: ["openai", "chatgpt", "gpt"] },
  { dom: /(^|\.)(deepmind\.google|deepmind\.com|blog\.google|research\.google|ai\.google)$/i, nombres: ["deepmind", "google", "gemini"] },
  { dom: /(^|\.)(ai\.meta\.com|about\.fb\.com|meta\.com)$/i, nombres: ["meta", "llama", "facebook"] },
  { dom: /(^|\.)(microsoft\.com)$/i, nombres: ["microsoft"] },
  { dom: /(^|\.)nvidia\.com$/i, nombres: ["nvidia"] },
  { dom: /(^|\.)(apple\.com|machinelearning\.apple\.com)$/i, nombres: ["apple"] },
];
const PRIMARIA_DIRECTA = /(^|\.)(github\.com|huggingface\.co)$|\.edu(\.[a-z]{2})?$|\.ac\.[a-z]{2}$/i;
const TEXTO_PRIMARIA = /\b(estudio|paper|investigaci[oó]n|comunicado|publicado en|study|research|press release|announcement)\b/i;
const CIENCIA = /\b(estudio|cient[ií]fic|investigaci[oó]n|paper|neurona|cerebro|organoide|gen[eé]tic|bacteria|virus|f[ií]sica|qu[ií]mic|astronom|cu[aá]ntic|modelo|inteligencia artificial|aprendizaje|algoritmo|neural|brain|study|research|quantum|protein)/i;
const STOP = new Set("de la el los las un una unos unas y o en con por para que del al se su sus es lo como más mas sobre entre desde ha han he fue ser son era pero sin ya este esta esto eso muy hay le les si no the of and in on for with to a an is are by from that this".split(" "));

const hostDe = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const esPdfUrl = (u: string) => { try { return /\.pdf$/i.test(new URL(u).pathname); } catch { return false; } };

/** URL comparable: sin utm/fbclid/gclid, sin #, host en minúscula, sin barra final. */
export function normalizarUrl(u: string): string {
  try {
    const x = new URL(u); x.hash = "";
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$|igshid$)/i.test(k)) x.searchParams.delete(k);
    x.hostname = x.hostname.toLowerCase();
    let s = x.href;
    if (x.pathname.length > 1 && !x.search) s = s.replace(/\/+$/, "");
    return s.replace(/\/\?/, "?");
  } catch { return u.trim(); }
}
/** arXiv /abs/ID → /pdf/ID (el PDF trae el texto completo). */
export function arxivPdf(u: string): string {
  const m = /^(https?:\/\/(?:www\.|export\.)?arxiv\.org)\/abs\/(.+)$/i.exec(u);
  return m ? `${m[1]}/pdf/${m[2].replace(/\.pdf$/i, "")}` : u;
}
/** bioRxiv / medRxiv: la página HTML pide verificación humana, pero `.full.pdf` suele bajar. Devuelve esa URL (o null si no es de ahí). */
export function biorxivPdf(u: string): string | null {
  const m = /^(https?:\/\/(?:www\.)?(?:biorxiv|medrxiv)\.org\/content\/(?:early\/\d+\/\d+\/\d+\/)?10\.\d+\/[\d.]+?v\d+)(?:\.(?:full|abstract|full-text))?(?:\.pdf)?(?:[?#].*)?$/i.exec(u);
  return m ? `${m[1]}.full.pdf` : null;
}
/** Servidor y DOI de una URL de bioRxiv/medRxiv (para la API de detalles). */
export function biorxivDoi(u: string): { servidor: string; doi: string } | null {
  const m = /^https?:\/\/(?:www\.)?(biorxiv|medrxiv)\.org\/content\/(10\.\d+\/[\d.]+?)(?:v\d+)?(?:\.[a-z-]+)*(?:\.pdf)?(?:[?#].*)?$/i.exec(u);
  return m ? { servidor: m[1].toLowerCase(), doi: m[2] } : null;
}

const INGLES = /\b(the|of|and|to|with|in|for|by|from|that|this|are|is|work|together)\b/gi, ESPANOL = /\b(de|la|el|los|las|que|una|con|por|para|del|se|su)\b/gi;
/** ¿El título parece inglés? (arXiv indexa en inglés: las consultas se arman con términos de un título inglés). */
export const pareceIngles = (t: string) => (t.match(INGLES)?.length ?? 0) >= 2 && !(t.match(ESPANOL)?.length);
const palabras = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
const sig = (t: string) => new Set(palabras(t).filter(w => w.length > 3 && !STOP.has(w)));
const compartidos = (a: Set<string>, b: Set<string>) => [...a].filter(x => b.has(x)).length;
/** Nombres propios y cifras a mitad de frase (no al inicio de oración): reconocen el mismo hecho contado en otro idioma. */
export function propios(t: string): Set<string> {
  return new Set((t.match(/(?<=[a-záéíóúñ,] )[A-ZÁÉÍÓÚÑ][\p{L}\d]{3,}/gu) ?? []).map(x => x.toLowerCase()));
}
const etiquetaHost = (h: string) => { const p = h.replace(/^www\./, "").split("."); const n = p.length > 2 && /^(co|com|org|ac|gov|edu)$/.test(p[p.length - 2]) ? p.length - 3 : p.length - 2; return (p[Math.max(0, n)] ?? "").toLowerCase(); };
/** ¿El texto del artículo nombra a la organización dueña de ese dominio? («corticallabs.com» ↔ «Cortical Labs») */
export const nombraHost = (host: string, texto: string) => { const e = etiquetaHost(host); return e.length >= 5 && texto.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").includes(e); };
/** Organizaciones que el artículo nombra (título + cuerpo): secuencias de mayúsculas («Genesis AI», «Cortical Labs») que se repiten o están en el título. La fuente primaria suele ser de la primera. */
export function empresasNombradas(titulo: string, texto: string, dominioArticulo = ""): string[] {
  const multi = /\b[A-ZÁÉÍÓÚÑ][\p{L}\d]{2,}(?:\s(?:AI|[A-ZÁÉÍÓÚÑ][\p{L}\d]{2,})){1,2}/gu, suelto = /(?<=[a-záéíóúñ,] )[A-ZÁÉÍÓÚÑ][\p{L}\d]{3,}/gu;   // una sola palabra solo a mitad de frase (no «Mejores» al inicio de una oración)
  const sitio = etiquetaHost(dominioArticulo), cuenta = new Map<string, number>();
  const valido = (n: string) => { const p = n.split(/\s/)[0].toLowerCase(); return !STOP.has(p) && p !== sitio && !MESES_Y_GENERICOS.has(p); };
  for (const [tx, peso] of [[titulo, 3], [texto, 1]] as const) for (const re of [multi, suelto]) for (const m of tx.match(re) ?? []) if (valido(m)) cuenta.set(m, (cuenta.get(m) ?? 0) + peso);
  for (const [n, c] of cuenta) if (!/\s/.test(n)) for (const [m, k] of cuenta) if (m !== n && m.startsWith(n + " ")) cuenta.set(n, c - k);   // «Genesis» dentro de «Genesis AI» no cuenta aparte
  return [...cuenta.entries()].filter(([n, c]) => c >= 3 && (/\s/.test(n) || c >= 4)).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([n]) => n).slice(0, 2);
}
const MESES_Y_GENERICOS = new Set("europa españa chile méxico francia alemania china estados unidos inteligencia artificial según ahora mientras además también cuando aunque porque pero así los las con sin una este esta enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre lunes martes miércoles jueves viernes sábado domingo".split(" "));
/** Dominios que una organización suele usar (sin «AI»: genesis.ai) para buscar su comunicado oficial. */
export function dominiosProbables(nombre: string): string[] {
  const base = nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, "").trim(), sinAi = base.replace(/\s+ai$/, "").replace(/\s+/g, "");
  const junto = base.replace(/\s+/g, ""), guion = base.replace(/\s+/g, "-");
  return [...new Set([...(base !== sinAi && sinAi.length >= 4 ? [`${sinAi}.ai`, `${sinAi}.com`] : []), `${junto}.com`, `${junto}.ai`, `${guion}.com`, `${guion}.ai`])].map(d => `https://www.${d}/`);
}
function esNoticia($: import("cheerio").CheerioAPI): boolean {
  return /article/i.test($('meta[property="og:type"]').attr("content") ?? "") || !!$('meta[property="article:published_time"]').length || /"@type"\s*:\s*"(News)?Article"/.test($('script[type="application/ld+json"]').text());
}

export interface EnlaceCrudo { href: string; texto: string }
export function clasificar(l: EnlaceCrudo, ctx: { titulo?: string; tema?: string; dominioArticulo?: string }): TipoFuente | null {
  const host = hostDe(l.href);
  if (!host || !/^https?:/i.test(l.href)) return null;
  if (SOCIAL.test(host) || ANUNCIO.test(l.href)) return null;
  if (PAPER_HOSTS.test(host) || esPdfUrl(l.href)) return "paper";
  if (ctx.dominioArticulo && (host === ctx.dominioArticulo || host.endsWith("." + ctx.dominioArticulo) || ctx.dominioArticulo.endsWith("." + host))) return null;   // navegación/etiquetas del mismo sitio
  const pajar = `${ctx.titulo ?? ""} ${ctx.tema ?? ""} ${l.texto}`.toLowerCase();
  if (PRIMARIA_DIRECTA.test(host)) return "primaria";
  if (ORGS.some(o => o.dom.test(host) && o.nombres.some(n => new RegExp(`\\b${n}\\b`).test(pajar)))) return "primaria";
  if (TEXTO_PRIMARIA.test(l.texto)) return "primaria";
  return "enlace";
}
const RANGO: Record<TipoFuente, number> = { paper: 0, primaria: 1, relacionada: 2, enlace: 3 };

async function descargar(f: typeof fetch, url: string, ms: number, accept = "text/html,application/xhtml+xml,application/pdf,*/*;q=0.8") {
  const res = await f(url, { headers: { "user-agent": UA, accept, "accept-language": "es-CL,es;q=0.9" }, redirect: "follow", signal: AbortSignal.timeout(Math.max(1, ms)) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const pdf = /pdf/i.test(res.headers.get("content-type") ?? "") || (buf.length > 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46);
  return { buf, pdf, texto: () => new TextDecoder("utf-8").decode(buf) };
}
const msg = (e: unknown) => { const m = e instanceof Error ? e.message : String(e); return /timeout|abort/i.test(m) ? "tardó más de 15 s" : m; };

function titulos($: import("cheerio").CheerioAPI): string {
  return ($('meta[property="og:title"]').attr("content") || $("h1").first().text() || $("title").first().text() || "").replace(/\s+/g, " ").trim();
}
function terminos(s: string, max = 6): string { return s.replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w.toLowerCase())).slice(0, max).join(" "); }

/** Noticias de Google News (RSS) → [{titulo, url}] */
export async function parsearNoticias(xml: string): Promise<Array<{ titulo: string; url: string }>> {
  const cheerio = await import("cheerio");
  const $ = cheerio.load(xml, { xmlMode: true });
  return $("item").map((_, it) => ({ titulo: $(it).children("title").first().text().trim(), url: $(it).children("link").first().text().trim() })).get().filter(r => r.url);
}
/** Entradas de la API de arXiv (Atom) → [{titulo, url}] con la URL /abs/. */
export async function parsearArxiv(xml: string): Promise<Array<{ titulo: string; url: string }>> {
  const cheerio = await import("cheerio");
  const $ = cheerio.load(xml, { xmlMode: true });
  return $("entry").map((_, it) => ({ titulo: $(it).children("title").first().text().replace(/\s+/g, " ").trim(), url: $(it).children("id").first().text().trim() })).get().filter(r => r.url);
}

/** Google News RSS entrega enlaces opacos (news.google.com/rss/articles/…): la dirección real sale de su propia página + batchexecute (sin llave, sin captcha). Devuelve null si no se pudo. */
export async function resolverGoogleNews(f: typeof fetch, url: string, ms = 8000): Promise<string | null> {
  let id = "";
  try { const u = new URL(url); if (u.hostname !== "news.google.com") return null; id = /\/(?:rss\/)?articles\/([^/?#]+)/.exec(u.pathname)?.[1] ?? ""; } catch { return null; }
  if (!id) return null;
  const cab = { "user-agent": UA, "accept-language": "en-US,en;q=0.9" };
  const pag = await (await f(`https://news.google.com/rss/articles/${id}?hl=en-US&gl=US&ceid=US:en`, { headers: cab, redirect: "follow", signal: AbortSignal.timeout(Math.max(1, ms)) })).text();
  const attr = (n: string) => new RegExp(`${n}="([^"]+)"`).exec(pag)?.[1];
  const sg = attr("data-n-a-sg"), ts = attr("data-n-a-ts");
  if (!sg || !ts) return null;
  const inner = JSON.stringify(["garturlreq", [["X", "X", ["X", "X"], null, null, 1, 1, "US:en", null, 1, null, null, null, null, null, 0, 1], "X", "X", 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0], id, Number(ts), sg]);
  const res = await f("https://news.google.com/_/DotsSplashUi/data/batchexecute", { method: "POST", headers: { ...cab, "content-type": "application/x-www-form-urlencoded;charset=UTF-8" }, body: "f.req=" + encodeURIComponent(JSON.stringify([[["Fbv4je", inner, null, "generic"]]])), signal: AbortSignal.timeout(Math.max(1, ms)) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const m = /garturlres\\?",\\?"(https?:.*?)\\?"[,\]]/.exec(await res.text());
  return m ? m[1].replace(/\\+u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : null;
}

/** Texto de un PDF con unpdf. unpdf TRANSFIERE (detacha) el ArrayBuffer que recibe: siempre se le pasa una copia, para poder guardar o reusar el original. */
export async function pdfTextoUnpdf(buf: Uint8Array): Promise<string> {
  const { extractText } = await import("unpdf");
  const r = await extractText(new Uint8Array(buf.slice(0)), { mergePages: false });
  return (r.text as string[]).join("\n\n");
}
const limpiarTexto = (t: string) => t.replace(/[ \t\r]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const slug = (u: string) => (hostDe(u) + "-" + (u.split("/").filter(Boolean).pop() ?? "doc").replace(/\.pdf$/i, "")).replace(/[^\w.-]+/g, "_").slice(0, 80);

export async function investigar(s: PasoInvestigar, deps: DepsInvestigar = {}): Promise<Investigacion> {
  const f = deps.fetch ?? fetch, ahora = deps.ahora ?? Date.now, log = deps.log ?? (() => {});
  const t0 = ahora();
  const restante = () => PRESUPUESTO_MS - (ahora() - t0);
  const maxFuentes = Math.max(1, Math.min(12, Math.round(Number(s.maxFuentes ?? 5)) || 5));
  const buscar = String(s.buscar ?? "si").trim().toLowerCase() !== "no", conPdf = String(s.pdf ?? "si").trim().toLowerCase() !== "no";
  const avisos: string[] = [], consultas: string[] = [];
  const url = String(s.url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) throw new Error("Investigar a fondo: falta la dirección (http o https) del artículo.");

  const hostsBloqueados = new Set<string>();
  let bloqueadas = 0, usosNavegador = 0, lector: LectorHtml | undefined;
  /** Respaldo para una fuente secundaria que bloquea al fetch: navegador sin cabeza, perfil aislado, máx. 3 por corrida. Devuelve el HTML o null (con el aviso ya puesto). */
  const viaNavegador = async (c: Cand, dominio: string, motivo: string): Promise<string | null> => {
    if (!deps.lectorNavegador) return null;
    const tope = c.silencio ? MAX_NAVEGADOR : MAX_NAVEGADOR - 1;   // el último cupo queda para el sitio de la empresa nombrada (fuente primaria)
    if (usosNavegador >= tope) { avisos.push(`${dominio} ${motivo}: ya usé el navegador sin cabeza en ${usosNavegador} fuentes en esta corrida, la salté.`); return null; }
    if (restante() < NAV_MIN_RESTANTE_MS) { avisos.push(`${dominio} ${motivo}: ya no quedaba tiempo para el navegador sin cabeza, la salté.`); return null; }
    usosNavegador++;
    try {
      lector ??= await deps.lectorNavegador();
      const h = await lector.leer(c.url);
      if (looksBlocked(h)) throw new Error("pide verificación humana");
      avisos.push(`${dominio} ${motivo}: la leí con el navegador sin cabeza.`);
      return h;
    } catch (e) {
      avisos.push(`${dominio} ${motivo}; con el navegador sin cabeza ${/verificaci/i.test(msg(e)) ? "sigue pidiendo verificación humana (no la resuelvo)" : `tampoco pude (${msg(e)})`}: la salté.`);
      return null;
    }
  };
  // 1) artículo principal
  const articulo = { url, titulo: "", texto: "" };
  let crudos: EnlaceCrudo[] = [], artOk = false;
  const leerPrincipal = async (): Promise<string> => {
    try { return await (deps.leerArticulo ? await deps.leerArticulo(url) : await (async () => { const d = await descargar(f, url, Math.min(DESCARGA_MS, restante())); const h = d.texto(); if (looksBlocked(h)) throw new Error("la página pide una verificación humana"); return h; })()); }
    catch (e) {
      if (!esBloqueo(e)) throw e;
      hostsBloqueados.add(hostDe(url)); bloqueadas++;
      const h = await viaNavegador({ url, tipo: "enlace", titulo: "" }, hostDe(url), `el artículo principal ${/verificaci/i.test(msg(e)) ? "pide verificación humana" : `bloquea la lectura automática (${msg(e)})`}`);
      if (h === null) throw e;   // sin ventana ni personas: la corrida sigue con las alternativas del mismo hecho
      return h;
    }
  };
  try {
    const html = await leerPrincipal();
    const cheerio = await import("cheerio");
    const $ = cheerio.load(html);
    articulo.titulo = titulos($);
    articulo.texto = limpiarTexto(String(await scrapeHtml(html, { op: "text", url, maxChars: TOPE_ARTICULO })));
    $("script,style,noscript,svg,nav,footer,header,aside,form").remove();
    const raiz = $("article").length ? $("article").first() : $("main").length ? $("main").first() : $("body");
    crudos = raiz.find("a[href]").map((_, a) => { let h = ""; try { h = new URL($(a).attr("href") ?? "", url).href; } catch { /* enlace roto */ } return { href: h, texto: $(a).text().replace(/\s+/g, " ").trim() }; }).get().filter(l => l.href);
    artOk = articulo.texto.length > 0;
    if (!artOk) avisos.push("El artículo no trajo texto legible.");
  } catch (e) { avisos.push(`No pude leer el artículo principal (${msg(e)}): sigo con otras fuentes del mismo hecho, sin esperar a nadie.`); }

  // 2) candidatos: enlaces del cuerpo
  const dominioArt = hostDe(url), tema = String(s.tema ?? "").trim() || articulo.titulo || (() => { try { return new URL(url).pathname.split("/").filter(Boolean).pop()?.replace(/\.\w+$/, "").replace(/[-_]+/g, " ") ?? ""; } catch { return ""; } })();
  const refTexto = `${articulo.titulo} ${articulo.texto}`;
  type Cand = { url: string; tipo: TipoFuente; titulo: string; /** adivinada (dominio de la empresa): si falla no se avisa */ silencio?: boolean; /** el texto debe nombrar a esta organización */ exigir?: string };
  const cands: Cand[] = [];
  for (const l of crudos) { const tipo = clasificar(l, { titulo: articulo.titulo, tema: s.tema, dominioArticulo: dominioArt }); if (tipo) cands.push({ url: l.href, tipo, titulo: l.texto }); }

  // 3) noticias relacionadas (Google News RSS, sin llave)
  if (buscar && tema && restante() > 0) {
    const q = encodeURIComponent(terminos(tema, 8));
    if (q) {
      const gn = `https://news.google.com/rss/search?q=${q}&hl=es-419&gl=CL&ceid=CL:es-419`;
      consultas.push(gn);
      try { for (const r of (await parsearNoticias((await descargar(f, gn, Math.min(DESCARGA_MS, restante()), "application/rss+xml, application/xml, */*")).texto())).slice(0, Math.max(5, Math.min(10, maxFuentes * 2)))) cands.push({ url: r.url, tipo: "relacionada", titulo: r.titulo }); }
      catch (e) { avisos.push(`La búsqueda de noticias relacionadas falló (${msg(e)}).`); }
    }
  }

  // 4) orden, dedupe, arXiv abs→pdf, bioRxiv → .full.pdf. Entre los «enlace», primero los de organizaciones que el artículo nombra.
  const vistos = new Set<string>([normalizarUrl(url)]);
  const ordenar = (lista: Cand[]) => lista.map((c, i) => ({ ...c, i, nombrada: c.tipo === "enlace" && nombraHost(hostDe(c.url), refTexto) }))
    .sort((a, b) => RANGO[a.tipo] - RANGO[b.tipo] || Number(b.nombrada) - Number(a.nombrada) || a.i - b.i)
    .map(c => ({ ...c, url: normalizarUrl(conPdf ? arxivPdf((c.tipo === "paper" && biorxivPdf(c.url)) || c.url) : c.url) }))
    .filter(c => { if (vistos.has(c.url)) return false; vistos.add(c.url); return true; });
  const cola = ordenar(cands);

  // 5) leer fuentes
  const fuentes: FuenteInvestigada[] = [];
  let total = 0, intentos = 0;
  const carpeta = String(s.carpeta ?? "").trim();
  const leerPdf = deps.pdfTexto ?? pdfTextoUnpdf;
  const guardarPdf = async (c: Cand, buf: Uint8Array) => { if (!carpeta) return undefined; await fs.mkdir(carpeta, { recursive: true }); const a = path.join(carpeta, `${slug(c.url)}.pdf`); await fs.writeFile(a, new Uint8Array(buf.slice(0))); return a; };
  /** bioRxiv/medRxiv: si la página o el PDF no se dejan leer, el resumen oficial viene por su API (sin llave). */
  const resumenBiorxiv = async (c: Cand) => {
    const d = biorxivDoi(c.url); if (!d) return null;
    const q = `https://api.biorxiv.org/details/${d.servidor}/${d.doi}`; consultas.push(q);
    const j = JSON.parse((await descargar(f, q, Math.min(DESCARGA_MS, Math.max(1, restante())), "application/json")).texto()) as { collection?: Array<{ title?: string; authors?: string; abstract?: string; date?: string; author_corresponding_institution?: string }> };
    const r = j.collection?.[j.collection.length - 1]; if (!r?.abstract) return null;
    return { titulo: String(r.title ?? ""), texto: limpiarTexto(`${r.title}\n${r.authors ?? ""} (${r.author_corresponding_institution ?? ""}, ${r.date ?? ""})\nResumen (API de ${d.servidor}; el texto completo no se pudo bajar): ${r.abstract}`) };
  };
  const leerFuente = async (c0: Cand): Promise<FuenteInvestigada | null> => {
    let c = c0;
    if (hostDe(c.url) === "news.google.com") {   // enlace opaco de Google News: se resuelve a la página real del medio
      const real = await resolverGoogleNews(f, c.url, Math.min(8000, Math.max(1, restante()))).catch(() => null);
      if (!real) { log(`[investigar] no pude resolver el enlace de Google News de «${c.titulo.slice(0, 60)}»`); return null; }
      const n = normalizarUrl(real);
      if (vistos.has(n) || hostsBloqueados.has(hostDe(n))) { log(`[investigar] ${real}: repetida o de un sitio que ya bloqueó`); return null; }
      vistos.add(n); c = { ...c, url: n };
    }
    const dominio = hostDe(c.url);
    let tipo = c.tipo, titulo = c.titulo, texto = "", archivo: string | undefined, bloqueoAvisado = false;
    try {
      let html: string | undefined;
      try {
        const d = await descargar(f, c.url, Math.min(c.silencio ? 6000 : DESCARGA_MS, restante()));
        if (d.pdf) {
          if (!conPdf) { avisos.push(`Omití el PDF de ${dominio} (descarga de PDF desactivada).`); return null; }
          archivo = await guardarPdf(c, d.buf);
          texto = limpiarTexto(await leerPdf(new Uint8Array(d.buf.slice(0))));
          if (titulo.length < 25) titulo = (texto.split("\n").find(l => l.trim().length >= 12) ?? "").trim().slice(0, 140) || titulo || path.basename(new URL(c.url).pathname);   // el texto del enlace («en un preprint») no es un título
        } else {
          html = d.texto();
          if (looksBlocked(html)) throw new Error("pide verificación humana");
        }
      } catch (e) {
        if (!esBloqueo(e) || c.tipo === "paper" || c.silencio) throw e;
        hostsBloqueados.add(dominio); bloqueadas++; bloqueoAvisado = true;
        const m = msg(e), motivo = /verificaci/.test(m) ? "pide verificación humana" : `bloquea la lectura automática (${m})`;
        html = (await viaNavegador(c, dominio, motivo)) ?? undefined;
        if (html === undefined) { if (!deps.lectorNavegador) avisos.push(`${dominio} ${motivo}: la salté.`); log(`[investigar] ${c.url}: ${m}`); return null; }
      }
      if (html !== undefined) {
        const $ = (await import("cheerio")).load(html);
        titulo = titulos($) || titulo;
        texto = limpiarTexto(String(await scrapeHtml(html, { op: "text", url: c.url, maxChars: TOPE_FUENTE })));
        if (c.silencio && texto.length < MIN_TEXTO && deps.lectorNavegador) {   // sitio de la empresa que se pinta con script: lo lee el navegador sin cabeza
          const h2 = await viaNavegador(c, dominio, "se pinta con script (la lectura directa trajo poco texto)");
          if (h2) { const $2 = (await import("cheerio")).load(h2); titulo = titulos($2) || titulo; texto = limpiarTexto(String(await scrapeHtml(h2, { op: "text", url: c.url, maxChars: TOPE_FUENTE }))); }
        }
        if (tipo === "enlace") {
          const noticia = esNoticia($);
          if (!noticia && nombraHost(dominio, refTexto)) tipo = "primaria";   // la organización del estudio, nombrada en el artículo
          else if (noticia && (compartidos(propios(refTexto), new Set(palabras(`${titulo} ${texto}`))) >= 3 || compartidos(sig(`${tema} ${articulo.titulo}`), sig(titulo)) >= 2)) tipo = "relacionada";   // otra noticia del mismo hecho
        }
      }
    } catch (e) {
      const alt = c.tipo === "paper" ? await resumenBiorxiv(c).catch(() => null) : null;
      if (!alt) {
        if (esBloqueo(e) && !c.silencio) { hostsBloqueados.add(dominio); if (!bloqueoAvisado) bloqueadas++; }
        if (!c.silencio) avisos.push(/verificaci/.test(msg(e)) ? `${dominio} pide verificación humana: no la leí.` : `No pude leer ${c.url} (${msg(e)}).`);
        log(`[investigar] ${c.url}: ${msg(e)}`); return null;
      }
      titulo = alt.titulo || titulo; texto = alt.texto; archivo = undefined;
      avisos.push(`${dominio}: leí solo el resumen oficial (la página o el PDF no se dejaron leer).`);
    }
    if (c.exigir && (!texto.toLowerCase().includes(c.exigir.toLowerCase()) || compartidos(new Set([...sig(`${tema} ${articulo.titulo}`), ...propios(refTexto)]), new Set(palabras(texto))) < 2)) { if (archivo) await fs.rm(archivo, { force: true }); return null; }   // el dominio adivinado no es de esa organización (o no trata de este tema)
    if (texto.length < (tipo === "paper" ? MIN_PAPER : MIN_TEXTO)) { if (!c.silencio) avisos.push(`${dominio} entregó muy poco texto (${texto.length} caracteres): la descarté.`); if (archivo) await fs.rm(archivo, { force: true }); return null; }
    return { n: 0, url: c.url, tipo, titulo, dominio, texto: texto.slice(0, TOPE_FUENTE), ...(archivo ? { archivo } : {}) };
  };
  const leerHasta = async (lista: Cand[], objetivo: number) => {
    for (const c of lista) {
      if (fuentes.length >= objetivo) break;
      if (hostsBloqueados.has(hostDe(c.url))) continue;   // ese sitio ya bloqueó: no se insiste con otra página suya
      if (intentos >= maxFuentes * 3 + 3) { avisos.push("Dejé de buscar más fuentes: varias no se pudieron leer."); break; }
      if (restante() <= 0) { avisos.push("Se acabó el tiempo de investigación (90 s): quedaron fuentes sin leer."); break; }
      if (total >= TOPE_TOTAL) { avisos.push("Llegué al tope de texto total (30.000 caracteres): quedaron fuentes sin leer."); break; }
      if (!c.silencio) intentos++;
      const r = await leerFuente(c); if (!r) continue;
      r.texto = r.texto.slice(0, Math.min(TOPE_FUENTE, TOPE_TOTAL - total)); total += r.texto.length;
      fuentes.push(r);
    }
  };
  await leerHasta(cola, maxFuentes);

  // 5b) fuentes bloqueadas (401/403/verificación) o cupo sin llenar: más candidatas del mismo hecho, la fuente primaria de la empresa nombrada y noticias en inglés
  try {
    if (buscar && restante() > 0 && (bloqueadas > 0 || fuentes.length < maxFuentes)) {
      avisos.push(bloqueadas > 0 ? `${bloqueadas} fuente(s) no se pudieron leer: busqué alternativas de la misma noticia (más resultados, inglés y la fuente de la empresa).` : "Quedaron cupos sin llenar: busqué más fuentes de la misma noticia.");
      const noticias = async (q: string, hl: string, gl: string, ceid: string, max = 8) => {
        const gn = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
        consultas.push(gn);
        try { return (await parsearNoticias((await descargar(f, gn, Math.min(DESCARGA_MS, Math.max(1, restante())), "application/rss+xml, application/xml, */*")).texto())).slice(0, max); }
        catch (e) { avisos.push(`La búsqueda de alternativas falló (${msg(e)}).`); return []; }
      };
      const libre = (u: string) => !hostsBloqueados.has(hostDe(u));
      // fuente primaria: la organización que el artículo nombra
      for (const [iEmp, emp] of empresasNombradas(articulo.titulo || tema, articulo.texto, dominioArt).entries()) {
        if (restante() <= 0) break;
        const nombre = emp.toLowerCase();
        const directas: Cand[] = (iEmp === 0 ? dominiosProbables(emp) : []).map(u => ({ url: u, tipo: "primaria" as const, titulo: emp, silencio: true, exigir: emp }));
        const lista: Cand[] = [];
        for (const [q, hl, gl, ceid] of [[`"${emp}" announces OR raises OR launches`, "en-US", "US", "US:en"], [`"${emp}" anuncia OR lanza OR ronda`, "es-419", "CL", "CL:es-419"]] as const)
          for (const r of await noticias(q, hl, gl, ceid)) if (r.titulo.toLowerCase().includes(nombre)) lista.push({ url: r.url, tipo: "relacionada", titulo: r.titulo });
        await leerHasta(ordenar(directas), fuentes.length + 1);                       // sitio o comunicado de la empresa (si el dominio adivinado la nombra)
        await leerHasta(ordenar(lista.filter(c => libre(c.url))), Math.max(maxFuentes, fuentes.length + 1));
      }
      // el mismo hecho contado en inglés: términos de un título inglés ya visto
      const tIngAlt = [...fuentes.map(x => x.titulo), ...cands.map(x => x.titulo)].find(pareceIngles);
      if (fuentes.length < maxFuentes && restante() > 0 && tIngAlt) {
        const lista = (await noticias(terminos(tIngAlt, 8), "en-US", "US", "US:en", 10)).map(r => ({ url: r.url, tipo: "relacionada" as const, titulo: r.titulo })).filter(c => libre(c.url));
        await leerHasta(ordenar(lista), maxFuentes);
      }
    }
  } catch (e) { avisos.push(`La búsqueda de alternativas falló (${msg(e)}).`); }

  // 6) arXiv indexa en inglés: términos de un título inglés ya leído (o de un candidato); entran solo resultados que comparten ≥2 términos con el tema
  if (buscar && tema && restante() > 0 && CIENCIA.test(`${tema} ${articulo.titulo}`)) {
    const tIng = fuentes.map(x => x.titulo).find(pareceIngles) ?? cands.map(x => x.titulo).find(pareceIngles);
    const t = terminos(tIng ?? tema, tIng ? 7 : 5).replace(/\s+/g, "+");
    if (t) {
      const ax = `http://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(t).replace(/%2B/g, "+")}&max_results=3`;
      consultas.push(ax);
      try {
        const ref = sig(`${tema} ${tIng ?? ""}`);
        const nuevos: Cand[] = [];
        for (const r of (await parsearArxiv((await descargar(f, ax, Math.min(DESCARGA_MS, restante()), "application/atom+xml, application/xml, */*")).texto())).slice(0, 3)) {
          if (compartidos(ref, sig(r.titulo)) >= 2) nuevos.push({ url: r.url, tipo: "paper", titulo: r.titulo });
          else log(`[investigar] arXiv descartado por no calzar con el tema: ${r.titulo}`);
        }
        const extra = ordenar(nuevos);
        await leerHasta(extra, fuentes.length + extra.length);
      } catch (e) { avisos.push(`La búsqueda en arXiv falló (${msg(e)}).`); }
    }
  }

  await lector?.cerrar().catch(() => undefined);

  // orden final: paper > primaria > relacionada > enlace (estable), tope maxFuentes
  const orden = fuentes.map((x, i) => ({ x, i })).sort((a, b) => RANGO[a.x.tipo] - RANGO[b.x.tipo] || a.i - b.i).map(o => o.x);
  for (const sobra of orden.slice(maxFuentes)) if (sobra.archivo) await fs.rm(sobra.archivo, { force: true });
  const final = orden.slice(0, maxFuentes).map((x, i) => ({ ...x, n: i + 1 }));
  if (!artOk && !final.length) throw new Error(`Investigar a fondo: no pude leer el artículo ni encontrar ninguna fuente. ${avisos.join(" ")}`.trim());
  if (!final.length) avisos.push("No encontré fuentes adicionales: trabaja con el texto del artículo.");
  return { articulo, fuentes: final, consultas, avisos: [...new Set(avisos)] };
}
