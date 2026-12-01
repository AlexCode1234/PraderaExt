/**
 * Módulos nativos de oficina y red: word (.docx), web (scraping sin navegador) y email (IMAP/SMTP).
 * Reciben el paso YA interpolado, igual que los de modules.ts.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { WordStep, WebStep, EmailStep } from "../types";
import { expandPath, asRows, type ModuleEnv } from "./modules";
import { noticiasOficiales } from "./noticiasOficiales";

// ---------------------------------------------------------------- word (.docx)
export async function runWord(s: WordStep, env: ModuleEnv) {
  const p = expandPath(s.path, env);
  if (s.op === "read") {
    const mammoth = await import("mammoth");
    return (await mammoth.extractRawText({ path: p })).value.trim();
  }
  const { Document, Packer, Paragraph, HeadingLevel, Table, TableRow, TableCell, WidthType, TextRun } = await import("docx");
  const children: unknown[] = [];
  if (s.heading) children.push(new Paragraph({ text: s.heading, heading: HeadingLevel.TITLE }));
  let tableRows: string[][] = [];
  const flushTable = () => {
    if (!tableRows.length) return;
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: tableRows.map((cells, i) => new TableRow({ children: cells.map(c => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: c, bold: i === 0 })] })] })) })),
    }));
    tableRows = [];
  };
  for (const raw of (s.text ?? "").split("\n")) {
    const t = raw.trimEnd();
    if (t.startsWith("|")) {
      const cells = t.split("|").slice(1, -1).map(c => c.trim());
      if (!cells.every(c => /^:?-+:?$/.test(c))) tableRows.push(cells);
      continue;
    }
    flushTable();
    if (t.startsWith("# ")) children.push(new Paragraph({ text: t.slice(2), heading: HeadingLevel.HEADING_1 }));
    else if (t.startsWith("## ")) children.push(new Paragraph({ text: t.slice(3), heading: HeadingLevel.HEADING_2 }));
    else if (t.startsWith("- ")) children.push(new Paragraph({ text: t.slice(2), bullet: { level: 0 } }));
    else children.push(new Paragraph({ text: t }));
  }
  flushTable();
  const doc = new Document({ sections: [{ children: children as never[] }] });
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, await Packer.toBuffer(doc));
  return p;
}

// ---------------------------------------------------------------- web / scraping
export class VerificacionWeb extends Error {}
const ERROR_CERTIFICADO = new Set(["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "SELF_SIGNED_CERT_IN_CHAIN"]);
async function leerCanalDeNoticias(url: string, headers: Record<string, string>, usarAlmacenSistema: boolean) {
  try {
    const res = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    return { html: await res.text(), status: res.status, ok: res.ok };
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code ?? "";
    if (!usarAlmacenSistema || process.platform !== "win32" || !process.env.SystemRoot || !ERROR_CERTIFICADO.has(code) || !url.startsWith("https://")) throw error;
    // El curl de Windows valida con el almacén del sistema. Solo se usa para canales públicos y sin cabeceras del usuario.
    const curl = path.win32.join(process.env.SystemRoot, "System32", "curl.exe");
    const { stdout } = await promisify(execFile)(curl, [
      "-q", "--fail", "--silent", "--show-error", "--location", "--max-redirs", "5", "--proto", "=https", "--proto-redir", "=https",
      "--max-time", "20", "--user-agent", headers["user-agent"], "--header", `Accept: ${headers.accept}`, "--", url,
    ], { windowsHide: true, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" });
    return { html: stdout, status: 200, ok: true };
  }
}
export async function runWeb(s: WebStep) {
  const headers = { "user-agent": "Mozilla/5.0 (compatible; PraderaBot/0.3)", accept: "text/html,application/xhtml+xml,*/*;q=0.8", "accept-language": "es-CL,es;q=0.9", ...(s.headers ?? {}) };
  const sinCabecerasPrivadas = !Object.keys(s.headers ?? {}).length;
  const res = s.op === "articles"
    ? await leerCanalDeNoticias(s.url, headers, sinCabecerasPrivadas)
    : await fetch(s.url, { headers, redirect: "follow" }).then(async r => ({ html: await r.text(), ok: r.ok, status: r.status }));
  const html = res.html;
  if (looksBlocked(html)) throw new VerificacionWeb("La página solicita una verificación humana. Comparte la lectura desde tu navegador cuando esté disponible.");
  // noticias: si la página anuncia su canal RSS/Atom, se lee ese (es la lista oficial y trae fechas)
  if (s.op === "articles" && !looksFeed(html)) {
    const feed = feedLink(html, s.url);
    if (feed) {
      const fr = await leerCanalDeNoticias(feed, { "user-agent": headers["user-agent"], accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" }, sinCabecerasPrivadas).catch(() => undefined);
      if (fr?.ok) { const rows = looksFeed(fr.html) ? extractArticles(fr.html, feed) : []; if (rows.length) return rows.slice(0, s.limit ?? 200); }
    }
  }

  if (!res.ok) throw new Error(`web: HTTP ${res.status} en ${s.url}`);
  return scrapeHtml(html, s);
}

/** ¿La respuesta es un muro anti-robots en vez de la página? (documento corto que pide verificar que eres humano) */
export function looksBlocked(html: string): boolean {
  // Un canal puede incluir HTML de artículos que hablan de CAPTCHA o de desafíos.
  if (/^\s*(?:(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->)\s*)*<(?:rss|feed|rdf:RDF)(?=[\s/>])/i.test(html)) return false;
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const challenge = /robot or human|are you (a )?human|verify (that )?you('| a)re (a )?human|eres (un )?humano|no soy un robot|unusual traffic|access denied|px-captcha/i;
  const challengeMarkup = /(?:id|class|data-sitekey)=["'][^"']*(?:captcha|challenge|turnstile|cf-chl|px-captcha)[^"']*["']|<iframe[^>]+(?:captcha|challenge|turnstile)/i;
  return challengeMarkup.test(html) || (text.length < 1500 && challenge.test(text));
}

/** Separado de la descarga para poder probarlo sin red. */
export async function scrapeHtml(html: string, s: Pick<WebStep, "op" | "selector" | "attr" | "limit" | "url"> & { maxChars?: number }) {
  const cheerio = await import("cheerio");
  const $ = cheerio.load(html);
  const limit = s.limit ?? 200;
  const abs = (h?: string) => { if (!h) return ""; try { return new URL(h, s.url).href; } catch { return h; } };
  const clean = (t: string) => t.replace(/[ \t\r]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  switch (s.op) {
    case "links":
      return $(s.selector ?? "a[href]").slice(0, limit).map((_, a) => ({ text: clean($(a).text()), href: abs($(a).attr("href")) })).get().filter(l => l.href);
    case "select": {
      if (!s.selector) throw new Error('web.select: falta "selector"');
      const attr = s.attr;
      return $(s.selector).slice(0, limit).map((_, el) => {
        if (!attr) return { text: clean($(el).text()), html: ($.html(el) ?? "").slice(0, 4000) };
        const v = $(el).attr(attr) ?? "";
        return attr === "href" || attr === "src" ? abs(v) : v;
      }).get();
    }
    case "products": return extractProducts($, s.url).slice(0, limit);
    case "articles": return (noticiasOficiales($, s.url) ?? extractArticles(html, s.url)).slice(0, limit);
    case "table": {
      const table = $(s.selector ?? "table").first();
      if (!table.length) return [];
      const rows: string[][] = [];
      table.find("tr").each((_, tr) => { rows.push($(tr).find("th,td").map((__, c) => clean($(c).text())).get()); });
      const head = rows[0] ?? [];
      return rows.slice(1, limit + 1).map(r => Object.fromEntries(r.map((v, i) => [head[i] || `col${i + 1}`, v])));
    }
    default: {
      $("script,style,noscript,svg,iframe,nav,footer,header").remove();
      const root = s.selector ? $(s.selector) : $("main").length ? $("main") : $("article").length ? $("article") : $("body");
      root.find("br").replaceWith("\n");
      root.find("p,div,li,h1,h2,h3,h4,tr,section").append("\n");
      return clean(root.text()).slice(0, s.maxChars ?? 60_000);
    }
  }
}

/**
 * Productos de una página de tienda como filas {nombre, precio, moneda, disponible, marca, sku, url, imagen, fuente}.
 * Sin IA: lee los datos estructurados que las tiendas publican para buscadores, en este orden:
 *  1) JSON-LD schema.org (Product / ItemList) · 2) el estado embebido de la app (__NEXT_DATA__ y similares) · 3) metadatos (og / itemprop).
 * `precio` queda como número cuando se puede. Si la tienda arma el precio solo con JavaScript en el navegador, devuelve [].
 */
export interface ProductRow { nombre: string; precio: number | string | null; moneda?: string; disponible?: boolean; marca?: string; sku?: string; url?: string; imagen?: string; fuente: string }
type CheerioRoot = ReturnType<typeof import("cheerio").load>;
const first = <T>(v: T | T[] | undefined): T | undefined => (Array.isArray(v) ? v[0] : v);
const numOr = (v: unknown): number | string | null => { if (v == null || v === "") return null; const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.,-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return isNaN(n) ? String(v) : n; };
export function extractProducts($: CheerioRoot, pageUrl: string): ProductRow[] {
  const abs = (h?: unknown) => { if (typeof h !== "string" || !h) return undefined; try { return new URL(h, pageUrl).href; } catch { return h; } };
  const out: ProductRow[] = [], seen = new Set<string>();
  const push = (p: ProductRow) => { const k = `${p.nombre}|${p.precio}`; if (!p.nombre || seen.has(k)) return; seen.add(k); out.push(p); };

  // 1) JSON-LD
  const fromLd = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(fromLd); return; }
    const n = node as Record<string, unknown>;
    if (n["@graph"]) fromLd(n["@graph"]);
    const type = ([] as unknown[]).concat(n["@type"] ?? []).map(String);
    if (type.includes("ItemList")) { fromLd(([] as unknown[]).concat(n.itemListElement ?? []).map(e => (e as Record<string, unknown>)?.item ?? e)); return; }
    if (!type.some(t => /Product/i.test(t))) return;
    const offer = first(n.offers as Record<string, unknown> | Record<string, unknown>[] | undefined) ?? {};
    const inner = first(offer.offers as Record<string, unknown>[] | undefined) ?? offer;
    const avail = String(inner.availability ?? offer.availability ?? "");
    const brand = n.brand as Record<string, unknown> | string | undefined;
    push({ nombre: String(n.name ?? "").trim(), precio: numOr(inner.price ?? offer.price ?? offer.lowPrice ?? (inner.priceSpecification as Record<string, unknown> | undefined)?.price),
      moneda: (inner.priceCurrency ?? offer.priceCurrency) as string | undefined, disponible: avail ? /InStock|LimitedAvailability|PreOrder/i.test(avail) : undefined,
      marca: typeof brand === "string" ? brand : (brand?.name as string | undefined), sku: (n.sku ?? n.mpn ?? n.gtin13) as string | undefined, url: abs(n.url ?? offer.url) ?? pageUrl, imagen: abs(first(n.image as string | string[] | undefined)), fuente: "json-ld" });
  };
  $('script[type="application/ld+json"]').each((_, el) => { try { fromLd(JSON.parse($(el).contents().text())); } catch { /* bloque JSON-LD mal formado: se ignora */ } });
  if (out.length) return out;

  // 2) estado embebido de la app (Next.js, Nuxt, etc.): objetos que tengan a la vez un nombre y un precio
  const NAME = ["displayName", "productName", "name", "title", "nombre"], PRICE = ["currentPrice", "price", "salePrice", "finalPrice", "BasePriceSales", "BasePriceReference", "precio", "priceNumber", "sellingPrice", "bestPrice"];
  const priceOf = (v: unknown, depth = 0): number | string | null => {
    if (v == null || depth > 3) return null;
    if (typeof v === "number") return v;
    if (typeof v === "string") { const n = numOr(v); return typeof n === "number" ? n : null; }
    if (typeof v === "object") for (const k of ["price", "value", "amount", "currentPrice", "priceString"]) { const r = priceOf((v as Record<string, unknown>)[k], depth + 1); if (r != null) return r; }
    return null;
  };
  const walk = (v: unknown, depth: number): void => {
    if (!v || typeof v !== "object" || depth > 14 || out.length >= 200) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    const o = v as Record<string, unknown>;
    const nk = NAME.find(k => typeof o[k] === "string" && (o[k] as string).length > 2 && (o[k] as string).length < 200);
    if (nk) {
      let price: number | string | null = null;
      for (const pk of PRICE) { price = priceOf(o[pk]); if (price != null) break; }
      if (price == null && o.priceInfo) price = priceOf(o.priceInfo) ?? priceOf((o.priceInfo as Record<string, unknown>).currentPrice);
      if (price != null) push({ nombre: String(o[nk]).trim(), precio: price, marca: typeof o.brand === "string" ? o.brand : undefined, sku: (o.sku ?? o.usItemId ?? o.id) as string | undefined,
        disponible: typeof o.available === "boolean" ? o.available : typeof o.availabilityStatus === "string" ? /IN_STOCK/i.test(o.availabilityStatus) : undefined, url: abs(o.canonicalUrl ?? o.url ?? o.slug) , fuente: "datos de la página" });
    }
    for (const k of Object.keys(o)) walk(o[k], depth + 1);
  };
  $('script#__NEXT_DATA__, script[type="application/json"]').each((_, el) => { const t = $(el).contents().text(); if (t.length < 50 || t.length > 6_000_000) return; try { walk(JSON.parse(t), 0); } catch { /* no era JSON */ } });
  if (out.length) return out;

  // 3) metadatos de una ficha de producto
  const meta = (sel: string) => $(sel).first().attr("content")?.trim();
  const name = meta('meta[property="og:title"]') ?? $("h1").first().text().trim();
  const price = meta('meta[property="product:price:amount"]') ?? meta('meta[property="og:price:amount"]') ?? $('[itemprop="price"]').first().attr("content") ?? $('[itemprop="price"]').first().text();
  if (name && price) push({ nombre: name, precio: numOr(price), moneda: meta('meta[property="product:price:currency"]') ?? $('[itemprop="priceCurrency"]').first().attr("content"), url: pageUrl, imagen: abs(meta('meta[property="og:image"]')), fuente: "metadatos" });
  if (out.length) return out;

  // 4) lo que se ve: tarjetas de producto de un listado, o el título + el primer precio de una ficha
  const priceText = (root: ReturnType<CheerioRoot>) => root.find('[class*="price" i], [class*="precio" i], [data-price]').filter((_, el) => /\d/.test($(el).text()) && $(el).text().trim().length < 40).first().text().trim();
  $('[class*="product" i], article, li').each((_, el) => {
    const card = $(el); if (card.find('[class*="product" i], article').length > 3) return;          // contenedor de muchas tarjetas: no es una tarjeta
    const title = card.find("h2, h3, h4, [class*='title' i], [class*='name' i], [class*='nombre' i]").first();
    const nm = (title.find("a").attr("title") ?? title.attr("title") ?? title.text()).trim(), pr = priceText(card);
    if (nm && nm.length < 200 && pr) push({ nombre: nm, precio: numOr(pr), url: abs(card.find("a[href]").first().attr("href")), fuente: "lo visible" });
  });
  if (out.length < 2) {                                  // una sola "tarjeta" = es una ficha: manda el título principal de la página
    const h1 = $("h1").first().text().trim(), pr = priceText($("body"));
    if (h1 && pr) return [{ nombre: h1, precio: numOr(pr), url: pageUrl, fuente: "lo visible" }];
  }
  return out;
}

/**
 * Noticias / artículos de un sitio como filas {titulo, url, fecha (AAAA-MM-DD), resumen, autor, fuente}.
 * Sin IA, en este orden: canal RSS/Atom → JSON-LD (NewsArticle / BlogPosting / ItemList) → lo visible (<article> o titulares con enlace y <time>).
 * `fecha` queda vacía si el sitio no la publica.
 */
export interface ArticleRow { titulo: string; url: string; fecha: string; resumen: string; autor?: string; imagen?: string; fuente: string }
export const looksFeed = (text: string) => /<(rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 3000));
export function feedLink(html: string, pageUrl: string): string | undefined {
  const m = html.match(/<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/i);
  const href = m?.[0].match(/href=["']([^"']+)["']/i)?.[1];
  if (!href) return undefined;
  try { return new URL(href.replace(/&amp;/g, "&"), pageUrl).href; } catch { return undefined; }
}
const day = (v: unknown): string => { if (!v) return ""; const d = new Date(String(v).trim()); return isNaN(d.getTime()) ? (String(v).match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "") : d.toISOString().slice(0, 10); };
const plain = (t: string) => t.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
export function extractArticles(content: string, pageUrl: string): ArticleRow[] {
  const host = (() => { try { return new URL(pageUrl).host.replace(/^www\./, ""); } catch { return pageUrl; } })();
  const abs = (h?: string) => { if (!h) return ""; try { return new URL(h.trim(), pageUrl).href; } catch { return h; } };
  const out: ArticleRow[] = [], seen = new Set<string>();
  const push = (a: Partial<ArticleRow>) => { const titulo = plain(a.titulo ?? ""), url = abs(a.url); if (!titulo || titulo.length < 4 || !url || seen.has(url)) return; seen.add(url); out.push({ titulo: titulo.slice(0, 300), url, fecha: day(a.fecha), resumen: plain(a.resumen ?? "").slice(0, 600), ...(a.autor ? { autor: plain(a.autor).slice(0, 120) } : {}), ...(a.imagen ? { imagen: abs(a.imagen) } : {}), fuente: host }); };

  // 1) canal RSS / Atom (se lee como texto: los <link> de RSS no sobreviven a un parser de HTML)
  if (looksFeed(content)) {
    const tag = (block: string, names: string[]) => { for (const n of names) { const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i")); if (m && m[1].trim()) return m[1]; } return ""; };
    for (const block of content.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? []) {
      const link = plain(tag(block, ["link"])) || block.match(/<link[^>]+rel=["']alternate["'][^>]*href=["']([^"']+)["']/i)?.[1] || block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] || plain(tag(block, ["guid", "id"]));
      const media = block.match(/<(?:media:content|media:thumbnail|enclosure)[^>]+(?:url|href)=["']([^"']+)["']/i)?.[1];
      const image = media && /\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(media) ? media : undefined;
      push({ titulo: tag(block, ["title"]), url: link, fecha: plain(tag(block, ["pubDate", "published", "updated", "dc:date"])), resumen: tag(block, ["description", "summary", "content:encoded", "content"]), autor: plain(tag(block, ["dc:creator", "author"])), imagen: image });
    }
    return out;
  }

  // 2) JSON-LD
  const fromLd = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(fromLd); return; }
    const n = node as Record<string, unknown>;
    if (n["@graph"]) fromLd(n["@graph"]);
    const type = ([] as unknown[]).concat(n["@type"] ?? []).map(String);
    if (type.includes("ItemList")) fromLd(([] as unknown[]).concat(n.itemListElement ?? []).map(e => (e as Record<string, unknown>)?.item ?? e));
    if (!type.some(t => /Article|BlogPosting|NewsArticle|Report/i.test(t))) return;
    const author = first(n.author as Record<string, unknown> | Record<string, unknown>[] | string | undefined);
    const image = first(n.image as string | string[] | undefined);
    push({ titulo: String(n.headline ?? n.name ?? ""), url: String(n.url ?? (n.mainEntityOfPage as Record<string, unknown> | undefined)?.["@id"] ?? n.mainEntityOfPage ?? ""), fecha: String(n.datePublished ?? n.dateCreated ?? n.dateModified ?? ""), resumen: String(n.description ?? ""), autor: typeof author === "string" ? author : String((author as Record<string, unknown> | undefined)?.name ?? ""), imagen: typeof image === "string" ? image : String((image as Record<string, unknown> | undefined)?.url ?? "") });
  };
  for (const m of content.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) { try { fromLd(JSON.parse(m[1])); } catch { /* bloque mal formado */ } }
  if (out.length >= 2) return out;

  // 3) lo visible: cada <article>, o cada titular (h2/h3) con enlace
  const blocks = content.match(/<article[\s>][\s\S]*?<\/article>/gi) ?? [];
  const scan = (block: string) => {
    const head = block.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i)?.[1] ?? "";
    const link = head.match(/<a[^>]+href=["']([^"']+)["']/i)?.[1] ?? block.match(/<a[^>]+href=["']([^"'#][^"']*)["']/i)?.[1];
    const time = block.match(/<time[^>]+datetime=["']([^"']+)["']/i)?.[1] ?? block.match(/<time[^>]*>([\s\S]*?)<\/time>/i)?.[1];
    const image = block.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i)?.[1];
    push({ titulo: head, url: link, fecha: time ? plain(time) : "", resumen: block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "", imagen: image });
  };
  if (blocks.length >= 2) blocks.forEach(scan);
  else for (const m of content.matchAll(/<h[23][^>]*>\s*<a[^>]+href=["'][^"']+["'][^>]*>[\s\S]*?<\/a>\s*<\/h[23]>/gi)) scan(m[0]);
  return out;
}

// ---------------------------------------------------------------- correo (IMAP / SMTP)
export type OutMail = { to: string; subject: string; text: string; inReplyTo?: string };
export const asMails = (v: unknown): OutMail[] => (asRows(v) as unknown as OutMail[]).filter(m => m && m.to && (m.subject || m.text));
export const asUids = (v: unknown): number[] => {
  if (Array.isArray(v)) return v.map(x => Number((x as { uid?: unknown })?.uid ?? x)).filter(Boolean);
  if (typeof v !== "string" || !v.trim()) return [];
  try { return asUids(JSON.parse(v)); } catch { return v.split(/[,\s]+/).map(Number).filter(Boolean); }
};

/** Arma el mensaje RFC822 de una respuesta/borrador. */
export async function buildRawMail(from: string, m: OutMail): Promise<Buffer> {
  const MailComposer = (await import("nodemailer/lib/mail-composer")).default;
  const reply = m.inReplyTo ? { inReplyTo: m.inReplyTo, references: m.inReplyTo } : {};
  return await new MailComposer({ from, to: m.to, subject: m.subject, text: m.text, ...reply }).compile().build();
}

export async function runEmail(s: EmailStep, env: ModuleEnv) {
  if (!s.host || !s.user || !s.pass) throw new Error("email: faltan host, user o pass (decláralos como vars; pass con secret: true)");
  if (s.op === "send") {
    const nodemailer = await import("nodemailer");
    const port = s.smtpPort ?? 465;
    const tx = nodemailer.createTransport({ host: s.smtpHost || s.host.replace(/^imap\./, "smtp."), port, secure: port === 465, auth: { user: s.user, pass: s.pass } });
    const sent: string[] = [];
    for (const m of asMails(s.messages)) {
      const reply = m.inReplyTo ? { inReplyTo: m.inReplyTo, references: m.inReplyTo } : {};
      await tx.sendMail({ from: s.user, to: m.to, subject: m.subject, text: m.text, ...reply });
      sent.push(m.to);
    }
    env.log(`[email] ${sent.length} enviados`);
    return { sent: sent.length, to: sent };
  }
  const { ImapFlow } = await import("imapflow");
  const port = s.port ?? 993;
  const client = new ImapFlow({ host: s.host, port, secure: port === 993, auth: { user: s.user, pass: s.pass }, logger: false });
  await client.connect();
  try {
    if (s.op === "draft") {
      let box = s.draftsBox;
      if (!box) box = (await client.list()).find(b => b.specialUse === "\\Drafts")?.path ?? "Drafts";
      const mails = asMails(s.messages);
      for (const m of mails) await client.append(box, await buildRawMail(s.user, m), ["\\Draft", "\\Seen"]);
      env.log(`[email] ${mails.length} borradores en ${box}`);
      return { drafts: mails.length, mailbox: box };
    }
    const lock = await client.getMailboxLock(s.mailbox ?? "INBOX");
    try {
      if (s.op === "markRead") {
        const uids = asUids(s.uids);
        if (uids.length) await client.messageFlagsAdd(uids.join(","), ["\\Seen"], { uid: true });
        return { marked: uids.length };
      }
      const { simpleParser } = await import("mailparser");
      const found = await client.search(s.unseen === false ? { all: true } : { seen: false }, { uid: true });
      const uids = (Array.isArray(found) ? found : []).slice(-(s.limit ?? 10));
      const out: Array<Record<string, unknown>> = [];
      for (const uid of uids) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const parsed = await simpleParser(msg.source);
        const from = parsed.from?.value?.[0];
        out.push({ uid, from: from?.address ?? "", fromName: from?.name ?? "", to: s.user, subject: parsed.subject ?? "", date: parsed.date?.toISOString() ?? "", messageId: parsed.messageId ?? "", text: (parsed.text ?? "").trim().slice(0, 6000) });
      }
      env.log(`[email] ${out.length} correos leídos`);
      return out;
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
}
