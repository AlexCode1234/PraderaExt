import { createHash } from "node:crypto";
import { esVerificacionVisible } from "./verificacionVisible";
import { permitido, dominiosDe, validarPasosPersonales } from "./navegadorReglas";
import type { BrowserResult } from "./navegador";

export interface LecturaPersonal { url: string; titulo: string; html: string }
export const MAX_HTML = 240_000;
export function urlPersonal(valor: unknown): string {
  const u = new URL(String(valor));
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) throw new Error("Comparte una dirección web sin credenciales.");
  u.hash = "";
  return u.href;
}
export const huellaUrl = (url: string) => createHash("sha256").update(urlPersonal(url)).digest("hex");

export function validarLectura(raw: unknown, esperada: string): LecturaPersonal {
  const d = raw as Partial<LecturaPersonal> | null;
  if (!d || typeof d.url !== "string" || urlPersonal(d.url) !== urlPersonal(esperada)) throw new Error("Comparte la pestaña de la dirección solicitada.");
  if (typeof d.html !== "string" || !d.html.trim() || d.html.length > MAX_HTML || typeof d.titulo !== "string" || d.titulo.length > 1024) throw new Error("La lectura de la pestaña está vacía o supera el límite.");
  if (esVerificacionVisible({widget:false, texto:d.html.replace(/<[^>]+>/g,"\n").trim().slice(0,1600)})) throw new Error("Completa la verificación en tu navegador antes de compartir.");
  return { url: urlPersonal(d.url), html: d.html, titulo: d.titulo };
}

type Paso = Record<string, unknown>;
export function destinoPersonal(step: Record<string, unknown>): string {
  const pasos = step.pasos as Paso[];
  const error = validarPasosPersonales(pasos);
  if (error) throw new Error(error);
  const url = urlPersonal(pasos[0].url);
  if (!permitido(url, dominiosDe(step)).ok) throw new Error("La página está fuera de los dominios permitidos.");
  return url;
}

export async function leerPasosPersonales(d: LecturaPersonal, pasos: Paso[]): Promise<BrowserResult> {
  const { load } = await import("cheerio");
  const $ = load(d.html);
  const lecturas: Record<string,unknown> = Object.create(null);
  let datos: unknown;
  for (const [i,p] of pasos.entries()) {
    if (p.op === "abrir") continue;
    const opciones = (Array.isArray(p.selector) ? p.selector : [p.selector || (p.como === "tabla" ? "table" : "body")]).map(String);
    const els = opciones.map(s => $(s)).find(col => col.length) ?? $([]);
    if (p.op === "contar") datos = els.length;
    else {
      if (!els.length) throw new Error("La pestaña compartida no contiene el elemento solicitado: " + opciones.join(", "));
      if (p.como === "tabla") {
        const filas = els.first().find("tr").toArray().map(tr => $(tr).find("th,td").toArray().map(c => $(c).text().trim()));
        const cab = els.first().find("th").length ? filas.shift() ?? [] : [];
        datos = filas.map(f => Object.fromEntries(f.map((v,j) => [cab[j] || "col"+(j+1),v])));
      } else if (p.como === "atributo") {
        const vals = els.toArray().map(e => $(e).attr(String(p.attr)) ?? null);
        datos = p.todos === true || p.todos === "true" ? vals : vals[0];
      } else if (p.como === "lista") datos = els.toArray().map(e => $(e).text().trim());
      else if (p.como === "html") datos = $.html(els.first());
      else datos = els.first().text().trim();
    }
    lecturas[String(p.guardar ?? "p"+(i+1))] = datos;
  }
  return { url:d.url, titulo:d.titulo, datos, lecturas, pasos:["Lectura compartida desde tu navegador"] };
}
