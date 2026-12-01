import { hostCalza, hostDe, normalizarSitio } from "../variablesGlobales";

/**
 * Reglas PURAS de la tarjeta «Navegador» (sin Node, sin navegador): las comparten el motor, el contrato del agente y el webview.
 * El que abre el navegador de verdad es src/runner/navegador.ts.
 */
export const MAX_PASOS = 40;
export const NOMBRE_PERFIL = /^[\w-]{1,40}$/;
const tpl = (v: unknown) => String(v ?? "").includes("{{");

// ---------------------------------------------------------------- seguridad de destinos
export function esRedLocal(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h === "::1" || h === "::") return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (m) { const [a, b] = [Number(m[1]), Number(m[2])]; return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); }
  return /^(fc|fd|fe80)/.test(h) && h.includes(":");
}
/** Lista efectiva de dominios permitidos: lo que la tarjeta declara, o el dominio de la primera dirección que abre. */
export function dominiosDe(step: { dominios?: unknown; pasos?: unknown }): string[] {
  const raw = step.dominios, list = Array.isArray(raw) ? raw : typeof raw === "string" && raw.trim() ? raw.split(/[\s,;]+/) : [];
  const out = list.map(d => normalizarSitio(d)).filter(Boolean);
  if (out.length) return [...new Set(out)];
  const pasos = Array.isArray(step.pasos) ? step.pasos as Array<{ op?: string; url?: unknown }> : [];
  const first = pasos.find(p => (p.op === "abrir" || p.op === "iniciar_sesion") && p.url);
  const h = first ? hostDe(String(first.url)) : "";
  return h ? [h] : [];
}
export function permitido(url: string, dominios: string[]): { ok: true } | { ok: false; motivo: string } {
  let u: URL; try { u = new URL(url); } catch { return { ok: false, motivo: `«${url.slice(0, 80)}» no es una dirección válida` }; }
  if (u.protocol === "file:") return { ok: false, motivo: "las direcciones file:// no están permitidas" };
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, motivo: `el protocolo ${u.protocol} no está permitido (solo http y https)` };
  const calza = dominios.some(d => hostCalza(u.hostname, d));
  if (esRedLocal(u.hostname) && !calza) return { ok: false, motivo: `${u.hostname} es una dirección de la red local: solo se abre si la pones en «dominios»` };
  if (!calza) return { ok: false, motivo: `${u.hostname} no está en los dominios permitidos de la tarjeta (${dominios.join(", ") || "ninguno"})` };
  return { ok: true };
}

/**
 * Qué hacer con UN pedido de red de la página.
 *  - «principal»: la pestaña misma se va a otro dominio (un SSO, por ejemplo). Se bloquea y se detiene el paso: decide la persona.
 *  - «formulario»: la pestaña envía un formulario a otro dominio. Se bloquea y se detiene el paso.
 *  - «protocolo»: la pestaña va a algo que no es web. Igual.
 *  - «tercero»: telemetría, un iframe de anuncios o de «entrar con Google», un POST de fondo. Se bloquea sin ruido: la página sigue.
 * Un iframe también es una «navegación» para el navegador: por eso importa si es el marco principal.
 */
export type DecisionRed = { accion: "seguir" } | { accion: "bloquear"; clase: "principal" | "formulario" | "protocolo" | "tercero"; motivo: string; host: string };
export function decidirRed(r: { url: string; metodo: string; navegacion: boolean; principal: boolean }, dominios: string[]): DecisionRed {
  let u: URL; try { u = new URL(r.url); } catch { return { accion: "seguir" }; }
  if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "about:") return { accion: "seguir" };
  const metodo = r.metodo.toUpperCase(), enPrincipal = r.navegacion && r.principal;
  if (!["http:", "https:", "ws:", "wss:"].includes(u.protocol)) return { accion: "bloquear", clase: enPrincipal ? "protocolo" : "tercero", motivo: `${u.protocol}// bloqueado`, host: "" };
  const calza = dominios.some(d => hostCalza(u.hostname, d));
  if (calza) return { accion: "seguir" };
  if (r.navegacion) return { accion: "bloquear", clase: !r.principal ? "tercero" : metodo === "POST" ? "formulario" : "principal", motivo: `${metodo === "POST" ? "envío de un formulario a" : r.principal ? "navegación a" : "marco incrustado de"} ${u.hostname}`, host: u.hostname };
  if (metodo !== "GET" && metodo !== "HEAD" && metodo !== "OPTIONS") return { accion: "bloquear", clase: "tercero", motivo: `${metodo} a ${u.hostname}`, host: u.hostname };
  if (esRedLocal(u.hostname)) return { accion: "bloquear", clase: "tercero", motivo: `red local ${u.hostname}`, host: u.hostname };
  return { accion: "seguir" };
}
/** Dirección sin parámetros ni fragmento: lo único de una URL que se guarda (ahí suelen viajar tokens). */
export const urlSinDatos = (url: string) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.origin + u.pathname : ""; } catch { return ""; } };

// ---------------------------------------------------------------- selectores
const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
/** `selector` puede ser CSS o `texto:…`, `rol:button|Entrar`, `aria:Entrar`; `texto`, `rol`+`nombre` también valen. Varias alternativas, en orden. */
export function selectores(p: { selector?: unknown; texto?: unknown; rol?: unknown; nombre?: unknown }): string[] {
  const out: string[] = [];
  const un = (x: string) => {
    const s = x.trim(); if (!s) return;
    let m: RegExpExecArray | null;
    if ((m = /^texto:\s*(.+)$/is.exec(s))) out.push(`::-p-text(${q(m[1].trim())})`);
    else if ((m = /^rol:\s*([\w-]+)\s*\|\s*(.+)$/is.exec(s))) out.push(`::-p-aria([role=${q(m[1])}][name=${q(m[2].trim())}])`);
    else if ((m = /^aria:\s*(.+)$/is.exec(s))) out.push(`::-p-aria(${q(m[1].trim())})`);
    else out.push(s);
  };
  const raw = p.selector, list = Array.isArray(raw) ? raw : raw != null && raw !== "" ? [raw] : [];
  for (const x of list) un(String(x));
  if (p.texto) out.push(`::-p-text(${q(String(p.texto))})`);
  if (p.rol && p.nombre) out.push(`::-p-aria([role=${q(String(p.rol))}][name=${q(String(p.nombre))}])`);
  else if (p.nombre) out.push(`::-p-aria(${q(String(p.nombre))})`);
  return out;
}
const OPS = ["abrir", "esperar", "leer", "contar", "clic", "escribir", "elegir", "tecla", "desplazar", "captura", "datos_de_red", "iniciar_sesion"] as const;
export const OPS_ESCRIBEN = ["clic", "escribir", "elegir", "tecla", "iniciar_sesion", "captura"];
/** ¿Alguno de los pasos escribe o actúa sobre la página (o en disco)? Cuenta como escritura (la prueba del editor no la ejecuta). */
export function pasosEscriben(pasos: unknown): boolean { return Array.isArray(pasos) && pasos.some(p => OPS_ESCRIBEN.includes(String((p as { op?: unknown })?.op))); }
/** ¿Alguno de los pasos saca datos hacia un tercero? (clic, escribir, elegir, tecla, iniciar_sesion): lo usa el modo Objetivo. */
export function pasosActuan(pasos: unknown): boolean { return Array.isArray(pasos) && pasos.some(p => ["clic", "escribir", "elegir", "tecla", "iniciar_sesion"].includes(String((p as { op?: unknown })?.op))); }

export function validarPasosPersonales(pasos: Record<string, unknown>[]): string | null {
  const abrir = pasos.filter(p => p.op === "abrir");
  if (pasos[0]?.op !== "abrir" || abrir.length !== 1 || pasos.length < 2) return "Para leer tu pestaña, usa un solo paso abrir seguido de leer o contar.";
  for (const p of pasos.slice(1)) {
    if (p.op !== "leer" && p.op !== "contar") return "Tu pestaña comparte lecturas. Para operar sobre la página elige explícitamente un perfil de Pradera.";
    if (p.texto || p.rol || p.nombre || [p.selector].flat().some(s => typeof s === "string" && /^(?:aria|texto|rol):/.test(s))) return "Para la pestaña compartida usa un selector CSS o lee el texto completo.";
    if (p.como === "atributo" && !["href","src","alt","title","id","class","role"].includes(String(p.attr))) return "Ese atributo no forma parte del contenido visible compartido.";
  }
  return null;
}

/** Validación estática de la tarjeta (sin ejecutar): la usa el contrato. Devuelve el primer problema o null. */
export function validarBrowser(s: Record<string, unknown>, id: string, vars?: Record<string, { secret?: boolean; sitio?: string }>, interpolado = false): string | null {
  const tpl = (v: unknown) => String(v ?? "").includes("{{");
  if (typeof s.pasos === "string") { if (!tpl(s.pasos)) return `los pasos de ${id} deben ser una lista (no un texto)`; return null; }
  if (!Array.isArray(s.pasos) || !s.pasos.length) return `a la tarjeta ${id} (navegador) le faltan los pasos ("pasos": una lista con abrir, leer, clic…)`;
  if (s.pasos.length > MAX_PASOS) return `la tarjeta ${id} (navegador) admite como máximo ${MAX_PASOS} pasos (tiene ${s.pasos.length}): parte el trabajo en dos tarjetas`;
  if (s.perfil != null && s.perfil !== "" && !NOMBRE_PERFIL.test(String(s.perfil)) && !tpl(s.perfil)) return `el perfil de ${id} no sirve (letras, números, guion y guion bajo, hasta 40: es el nombre de una carpeta de Pradera, no una ruta)`;
  for (const [i, raw] of s.pasos.entries()) {
    const p = (raw ?? {}) as Record<string, unknown>, op = String(p.op ?? ""), n = `${id} (paso ${i + 1}: ${op || "?"})`;
    if (!OPS.includes(op as never)) return `operación de navegador desconocida «${op}» en ${id}, paso ${i + 1} (${OPS.join(", ")})`;
    if (op === "abrir" && !p.url) return `a ${n} le falta la dirección ("url")`;
    if (op === "esperar" && !p.selector && !p.texto && !p.red_quieta && !p.ms) return `a ${n} le falta qué esperar ("selector", "texto", "red_quieta" o "ms")`;
    if (op === "leer") { const como = String(p.como ?? "texto"); if (!["texto", "html", "tabla", "lista", "atributo"].includes(como) && !tpl(p.como)) return `${n}: «como» debe ser texto, html, tabla, lista o atributo`; if (como === "atributo" && !p.attr) return `a ${n} le falta el atributo ("attr")`; }
    if (["contar", "clic", "escribir", "elegir"].includes(op) && !selectores(p).length) return `a ${n} le falta dónde (“selector”, “texto” o “rol” + “nombre”)`;
    if ((op === "escribir" || op === "elegir") && (p.valor == null || p.valor === "")) return `a ${n} le falta el valor ("valor")`;
    if (op === "tecla" && !p.tecla) return `a ${n} le falta la tecla ("tecla")`;
    if (op === "captura" && !p.path) return `a ${n} le falta dónde guardar la imagen ("path")`;
    if (op === "datos_de_red" && !p.patron) return `a ${n} le falta el patrón de la dirección ("patron") cuyas respuestas JSON se leen`;
    if (op === "iniciar_sesion") {
      if (!p.url) return `a ${n} le falta la dirección de la página de ingreso ("url")`;
      if (!p.usuario) return `a ${n} le falta el usuario ("usuario")`;
      const clave = String(p.clave ?? "").trim();
      let m: RegExpExecArray | null = null;
      if (interpolado) { if (!clave) return `a ${n} le falta la clave`; }
      else {
        m = /^\{\{\s*(vars|global)\.([A-Za-z_][\w-]*)\s*\}\}$/.exec(clave);
        if (!m) return `la clave de ${n} debe ser EXACTAMENTE una referencia a una variable secreta ({{global.NOMBRE}} o {{vars.NOMBRE}}), nunca un texto escrito en la tarjeta`;
        if (m[1] === "vars" && vars && !vars[m[2]]?.secret) return `la clave de ${n} apunta a {{vars.${m[2]}}}, que no está declarada como secreta ("secret": true) en las entradas de la plantilla`;
      }
      const ex = p.exito as Record<string, unknown> | undefined;
      if (!ex || typeof ex !== "object" || (!ex.selector && !ex.url_contiene)) return `a ${n} le falta cómo saber que entró: "exito": {"selector": "…"} o {"url_contiene": "…"}`;
      if (m) { const sitio = (m[1] === "vars" && vars?.[m[2]]?.sitio) || p.sitio; if (!sitio && m[1] === "vars") return `${n}: la variable {{vars.${m[2]}}} no tiene «sitio»: declara "sitio" (por ejemplo "example.com") en la tarjeta o en la entrada`; }
      if (p.sitio && !normalizarSitio(p.sitio) && !tpl(p.sitio)) return `el sitio de ${n} no es un dominio válido`;
    }
  }
  return s.perfil == null || s.perfil === "" ? validarPasosPersonales(s.pasos as Record<string, unknown>[]) : null;
}

