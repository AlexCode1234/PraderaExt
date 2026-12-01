import type { CheerioAPI } from "cheerio";
import type { ArticleRow } from "./office";

const fechaEn = /(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,?\s+\d{4})?/i;

export function noticiasOficiales($: CheerioAPI, pagina: string, hoy = new Date()): ArticleRow[] | undefined {
  const base = new URL(pagina), fuente = base.hostname.replace(/^www\./, "");
  const notas = new Map<string, ArticleRow>();
  const agregar = (link: string, titulo: string, fecha: string, resumen: string) => {
    let url: URL;
    try { url = new URL(link, base); } catch { return; }
    const d = new Date(fecha);
    if (!titulo.trim() || url.origin !== base.origin || !Number.isFinite(d.getTime()) || d > hoy) return;
    notas.set(url.href, { titulo: titulo.replace(/\u200b/g, "").trim().slice(0, 300), fecha: d.toISOString().slice(0, 10), resumen: resumen.trim().slice(0, 600), url: url.href, fuente });
  };
  if (fuente === "anthropic.com" && base.pathname.replace(/\/$/, "") === "/news") {
    $('main a[href^="/news/"]').each((_, element) => {
      const enlace = $(element), titulo = enlace.find("h2,h3,h4").first().text();
      if (!titulo) return;
      let card = enlace;
      for (let i = 0; i < 4 && !card.find("time").length; i++) card = card.parent();
      const time = card.find("time");
      if (time.length === 1) agregar(enlace.attr("href")!, titulo, time.attr("datetime") ?? time.text(), enlace.find("p").first().text());
    });
  } else if (fuente === "claude.com" && /^\/(?:[a-z]{2}\/)?resources\/articles\/?$/.test(base.pathname)) {
    $('main a[href*="/resources/articles/"]').each((_, element) => {
      const card = $(element);
      const fecha = card.find('[class*="__meta"]').first().text().match(fechaEn)?.[0];
      if (fecha) agregar(card.attr("href")!, card.find('h2,h3,h4,[class*="__title"]').first().text(), fecha, card.find("p").first().text());
    });
  } else if (fuente === "api-docs.deepseek.com" && base.pathname.startsWith("/updates")) {
    let fecha = "";
    $("main h2,main h3").each((_, element) => {
      const heading = $(element), id = heading.attr("id");
      if (element.name === "h2") fecha = heading.text().match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? "";
      else if (id && fecha) agregar(`?release=${encodeURIComponent(id)}#${encodeURIComponent(id)}`, heading.text(), fecha, heading.next("p").text());
    });
  } else if (fuente === "docs.x.ai" && base.pathname.replace(/\/$/, "") === "/developers/release-notes") {
    $('main h3[id]').each((_, element) => {
      const heading = $(element);
      let bloque = heading.parent(), dia: string | undefined;
      for (let i = 0; i < 3 && bloque.find("h3").length === 1; i++, bloque = bloque.parent()) {
        dia = bloque.children().first().text().match(fechaEn)?.[0] ?? bloque.prev().text().trim().match(/^\D+\d{1,2}$/)?.[0];
        if (dia) break;
      }
      if (!dia) return;
      const fechaPublicada = Array.from(bloque.text().matchAll(new RegExp(fechaEn.source, "gi")), m => m[0])
        .find(f => f.startsWith(dia) && /\b\d{4}\b/.test(f));
      let fecha = fechaPublicada ?? `${dia}, ${hoy.getUTCFullYear()}`;
      if (!fechaPublicada && new Date(fecha) > hoy) fecha = `${dia}, ${hoy.getUTCFullYear() - 1}`;
      agregar(`#${heading.attr("id")}`, heading.text(), fecha, bloque.find("p").first().text());
    });
  } else return undefined;
  return [...notas.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
}
