/**
 * Las ENTRADAS de una plantilla en el panel del bot (0.24.1). Funciones puras que devuelven HTML, para que las pruebas comprueben qué control se dibuja sin abrir el IDE.
 * Cada `tipo` (src/types.ts · TemplateVar) dibuja su control; lo que se guarda en el bot es siempre el valor que usa el flujo (el id de la conexión, de la voz, de la cuenta…),
 * nunca el nombre que se ve. Un valor guardado que no está en la lista (conexión borrada, un id escrito a mano) se muestra tal cual con un aviso, sin perderlo en silencio.
 */
import type { TemplateVar, Connection, ConnVoice } from "../src/types";
import { vocesDisponibles, resolverIdVoz } from "../src/voces";
import { selectorVocesMultiples } from "./voz";
import type { AccountInfo } from "../src/services";
import { tipoDe, esFaltante, rotuloVacio, conexionesDeClase, esDeClase, revisarConexion, reparacionConexionVoz, agruparEntradas, type GrupoEntradas } from "../src/runner/entradas";

import { esRedMarca, type GrupoCuentas } from "../src/gruposCuentas";
export interface CtxEntradas {
  grupo?: GrupoCuentas;
  conexiones: Connection[];
  cuentas: AccountInfo[];
  perfiles: string[];
  bases: Array<{ id: string; name: string }>;
  /** Lo escrito en el bot (`bot.vars`): vacío o ausente = vale el de fábrica. */
  valores: Record<string, string | null | undefined>;
  /** Nombres de las entradas secretas que ya tienen valor guardado. */
  secretos: string[];
  /** La conexión de IA del bot (los modelos se ofrecen de ella si la entrada no dice de cuál depende). */
  motor?: string;
  /** Todas las entradas de la plantilla (para resolver `de` y `mismaQue`). */
  vars: Record<string, TemplateVar>;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const slugGrupo = (g: string) => g.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "general";

/** El valor que cuenta de una entrada: el del bot o, si no tiene, el de fábrica. */
export const valorDe = (k: string, d: TemplateVar | undefined, c: Pick<CtxEntradas, "valores">): string => { const v = c.valores[k]; return v !== undefined && v !== null && String(v) !== "" ? String(v) : (d?.default ?? ""); };

interface Op { v: string; l: string; extra?: string }
const opt = (o: Op, cur: string) => `<option value="${esc(o.v)}" ${o.v === cur ? "selected" : ""}${o.extra ? " " + o.extra : ""}>${esc(o.l)}</option>`;
/** Una lista desplegable con la opción vacía rotulada y, si el valor guardado no está, ese valor tal cual (marcado). */
function lista(k: string, vacio: string, ops: Op[], cur: string, conVacio = true): string {
  const esta = !cur || ops.some(o => o.v === cur);
  return `<select id="ent-${esc(k)}" data-var="${esc(k)}">${conVacio ? opt({ v: "", l: vacio }, cur) : ""}${ops.map(o => opt(o, cur)).join("")}${esta ? "" : `<option value="${esc(cur)}" selected>${esc(cur.length > 50 ? cur.slice(0, 47) + "…" : cur)} (no está en la lista)</option>`}</select>`;
}
const aviso = (txt: string) => `<p class="iwarn ientrada-aviso" role="alert">${esc(txt)}</p>`;
const ayuda = (txt: string) => `<p class="ihelp">${txt}</p>`;
const textoLibre = (k: string, d: TemplateVar, cur: string) => `<input id="ent-${esc(k)}" data-var="${esc(k)}" type="text" ${d.required ? "required aria-required=\"true\"" : ""} value="${esc(cur)}" placeholder="${esc(d.default || "escribe aquí")}" spellcheck="false" autocomplete="off">`;

/** La conexión elegida en una entrada de conexión (por id o por nombre). */
function conexionDeEntrada(nombre: string | undefined, c: CtxEntradas): Connection | undefined {
  if (!nombre) return undefined;
  const d = c.vars[nombre], v = valorDe(nombre, d, c).trim(); if (!v) return undefined;
  return c.conexiones.find(x => x.id === v) ?? c.conexiones.find(x => x.name.trim().toLowerCase() === v.toLowerCase());
}

/** El control (y sus avisos) de UNA entrada no secreta. `cur` = lo guardado en el bot (sin el de fábrica): así «no escribí nada» no se confunde con «escribí lo mismo». */
export function controlEntrada(k: string, d: TemplateVar, c: CtxEntradas): string {
  const t = tipoDe(d), cur = c.valores[k] === null || c.valores[k] === undefined ? "" : String(c.valores[k]);
  if (c.grupo && t === "cuenta" && esRedMarca(d.servicio)) {
    const a = c.cuentas.find(x => x.id === c.grupo!.cuentas[d.servicio as keyof GrupoCuentas["cuentas"]]);
    return ayuda(c.grupo.nombre + " · " + (a ? a.name + (a.ready ? "" : " · falta conectar") : "Sin cuenta de esta red"));
  }
  let efectivo = valorDe(k, d, c);
  switch (t) {
    case "texto-largo": return `<textarea id="ent-${esc(k)}" data-var="${esc(k)}" rows="3" ${d.required ? "required aria-required=\"true\"" : ""} placeholder="${esc(d.default || "escribe aquí")}" spellcheck="false">${esc(cur)}</textarea>`;
    case "numero": {
      const mal = efectivo.trim() && !/^-?\d+([.,]\d+)?$/.test(efectivo.trim()) && !efectivo.includes("{{");
      return `<input id="ent-${esc(k)}" data-var="${esc(k)}" type="text" inputmode="decimal" ${d.required ? "required aria-required=\"true\"" : ""} value="${esc(cur)}" placeholder="${esc(d.default || "un número")}" spellcheck="false">${mal ? aviso(`«${efectivo.slice(0, 30)}» no es un número.`) : ""}`;
    }
    case "si-no": {
      const ok = efectivo === "si" || efectivo === "no" || efectivo === "";
      return lista(k, "—", [{ v: "si", l: "Sí" }, { v: "no", l: "No" }], efectivo, !d.default) + (ok ? "" : aviso(`«${efectivo.slice(0, 30)}» no es sí ni no: elige una.`));
    }
    case "opcion": {
      const ops = (d.opciones ?? []).map(o => (typeof o === "string" ? { v: o, l: o } : { v: o.valor, l: o.etiqueta || o.valor }));
      const esta = !efectivo || ops.some(o => o.v === efectivo);
      return lista(k, d.vacio?.trim() || (d.required ? "Elige una…" : "—"), ops, efectivo, !d.default) + (esta ? "" : aviso(`«${efectivo.slice(0, 40)}» no es una de las opciones: elige una.`));
    }
    case "conexion": {
      const clase = d.clase ?? "texto", cs = conexionesDeClase(c.conexiones, clase), rev = revisarConexion(efectivo, clase, c.conexiones);
      const ops = cs.map(x => ({ v: x.id, l: x.name }));
      const cur2 = rev.estado === "nombre" ? rev.id : efectivo;      // escribieron el NOMBRE: la lista lo muestra elegido
      let html = lista(k, rotuloVacio(d), ops, cur2);
      if (rev.estado === "mal") {
        html += aviso(rev.mensaje);
        const fix = reparacionConexionVoz(k, d, efectivo, c.vars, c.valores, c.conexiones);
        if (fix) {
          const label = fix.nombreVoz === fix.voz ? `Mover el ID a «${c.vars[fix.entradaVoz]?.etiqueta || fix.entradaVoz}» y usar «${fix.nombreConexion}»` : `Usar «${fix.nombreVoz}» con «${fix.nombreConexion}»`;
          html += `<p class="ihelp"><button type="button" class="btn sm" data-reparar-conexion="${esc(k)}" data-voz="${esc(fix.entradaVoz)}" data-conexion="${esc(fix.conexion)}" data-id-voz="${esc(fix.voz)}">${esc(label)}</button></p>`;
        }
      }
      else if (!cs.length) html += ayuda(`Aún no tienes una conexión ${clase === "voz" ? "de voz" : clase === "imagen" ? "de imágenes" : clase === "texto" ? "de IA" : "de ElevenLabs"}. <button type="button" class="btn sm" data-crear-conexion>Crear conexión</button>`);
      const otra = d.mismaQue ? c.vars[d.mismaQue] : undefined, hermana = d.mismaQue ? conexionDeEntrada(d.mismaQue, c) : undefined;
      if (otra && hermana && !efectivo.trim() && esDeClase(hermana, clase)) html += ayuda(`<button type="button" class="btn sm" data-usar-misma="${esc(k)}" data-valor="${esc(hermana.id)}">Usar la misma que «${esc(otra.etiqueta || d.mismaQue)}»: ${esc(hermana.name)}</button>`);
      return html;
    }
    case "voces": return selectorVocesMultiples(conexionDeEntrada(d.de, c), efectivo, `data-var="${esc(k)}"`);
    case "voz": {
      const conn = conexionDeEntrada(d.de, c), vs: ConnVoice[] = conn?.kind === "elevenlabs" ? vocesDisponibles(conn) : [];
      if (conn?.kind === "elevenlabs" && efectivo) { try { efectivo = resolverIdVoz(conn, efectivo); } catch { /* el aviso conserva la referencia desconocida */ } }
      const rotulo = rotuloVacio(d);
      if (conn && conn.kind === "elevenlabs" && vs.length) {
        const sel = lista(k, `${rotulo}${conn.voice ? ` (${vs.find(v => v.id === conn.voice)?.name ?? conn.voice})` : ""}`, vs.map(v => ({ v: v.id, l: `${v.name}${v.idioma ? ` · ${v.idioma}` : ""}${v.categoria ? ` · ${v.categoria}` : ""}`, ...(v.preview ? { extra: `data-preview="${esc(v.preview)}"` } : {}) })), efectivo);
        const actual = vs.find(v => v.id === efectivo) ?? (!efectivo ? vs.find(v => v.id === conn.voice) : undefined);
        return `${sel}${actual ? `<p class="ihelp">Voz de ${esc(conn.name)} · ID <code>${esc(actual.id)}</code></p>` : ""}<p class="ihelp ivozbtns"><button type="button" class="btn sm" data-act="voices" data-conn="${esc(conn.id)}">Actualizar voces</button><button type="button" class="btn sm" data-oir ${actual?.preview ? `data-url="${esc(actual.preview)}"` : "hidden"} aria-label="Oír esta voz">Oír</button></p>${vs.some(v => v.id === efectivo) || !efectivo ? "" : aviso("Ese id no está entre las voces de la conexión elegida: puede ser de otra cuenta. Elige una de la lista o déjalo vacío.")}`;
      }
      const donde = !d.de ? "" : !conn ? ayuda(`Elige primero la conexión en «${esc(c.vars[d.de]?.etiqueta || d.de)}»: de ahí salen las voces.`)
        : conn.kind === "elevenlabs" ? ayuda(`Aún no traje las voces de tu cuenta ElevenLabs. <button type="button" class="btn sm" data-act="voices" data-conn="${esc(conn.id)}">Actualizar voces</button> (o escribe el id de una voz).`)
        : ayuda("Esta conexión no entrega una lista de voces: escribe el nombre o el id de la voz, o déjalo vacío para la de la conexión.");
      return `${textoLibre(k, d, cur)}${donde}`;
    }
    case "modelo": {
      const conn = d.de ? conexionDeEntrada(d.de, c) : c.conexiones.find(x => x.id === c.motor), ms = conn?.models ?? [];
      if (!ms.length) return `${textoLibre(k, d, cur)}${ayuda(conn ? "Esta conexión aún no trajo su lista de modelos (Tools y MCP → Conexiones → Actualizar modelos): escribe el nombre del modelo o déjalo vacío." : "Elige primero la conexión: de ahí salen los modelos.")}`;
      return lista(k, `${rotuloVacio(d)}${conn?.model ? ` (${conn.model})` : ""}`, ms.map(m => ({ v: m.id, l: m.label || m.id })), efectivo);
    }
    case "cuenta": {
      const cs = c.cuentas.filter(a => a.service === d.servicio);
      const html = lista(k, rotuloVacio(d), cs.map(a => ({ v: a.id, l: a.name })), efectivo);
      return html + (cs.length ? "" : ayuda(`Aún no tienes una cuenta de ${esc(d.servicio ?? "ese servicio")}. <button type="button" class="btn sm" data-crear-cuenta>Crear cuenta</button>`));
    }
    case "perfil-navegador": {
      const html = lista(k, rotuloVacio(d), c.perfiles.map(p => ({ v: p, l: p })), efectivo);
      return html + (c.perfiles.length ? "" : ayuda(`Aún no hay perfiles de navegador: créalo en Tools y MCP → Navegador («Abrir para iniciar sesión»), o escribe un nombre. ${textoLibre(k, d, cur)}`));
    }
    case "pagina-meta": {
      const cuentaSel = d.de ? c.valores[d.de] || c.vars[d.de]?.default || "" : "";
      const cs = c.cuentas.filter(a => a.service === "meta" && (!cuentaSel || a.id === cuentaSel || a.name === cuentaSel));
      const paginas: Op[] = [];
      for (const a of cs) { try { const l = JSON.parse(a.fields.paginas || "[]") as Array<{ id: string; name: string }>; for (const p of l) if (p?.id && p.name) paginas.push({ v: p.id, l: cs.length > 1 ? `${p.name} · ${a.name}` : p.name }); } catch { /* lista ilegible: se muestra vacía */ } }
      if (!paginas.length) return `${textoLibre(k, d, cur)}${ayuda(cs.length ? "La cuenta aún no trajo sus páginas: en Tools y MCP → Cuentas pulsa «Probar» y vuelve aquí." : `Aún no tienes una cuenta de Meta. <button type="button" class="btn sm" data-crear-cuenta>Crear cuenta</button>`)}`;
      return lista(k, rotuloVacio(d), paginas, efectivo);
    }
    case "base-de-datos": return lista(k, rotuloVacio(d), c.bases.map(b => ({ v: b.id, l: b.name })), efectivo);
    case "carpeta": case "archivo":
      return `<span class="irutarow"><input id="ent-${esc(k)}" data-var="${esc(k)}" type="text" ${d.required ? "required aria-required=\"true\"" : ""} value="${esc(cur)}" placeholder="${esc(d.default || (t === "carpeta" ? "elige una carpeta" : "elige un archivo"))}" spellcheck="false" autocomplete="off"><button type="button" class="btn sm" data-elegir="${esc(k)}" data-modo="${t}">Elegir…</button></span>`;
    case "url": {
      const mal = efectivo.trim() && !efectivo.includes("{{") && !/^https?:\/\/\S+$/i.test(efectivo.trim());
      return `<input id="ent-${esc(k)}" data-var="${esc(k)}" type="text" inputmode="url" ${d.required ? "required aria-required=\"true\"" : ""} value="${esc(cur)}" placeholder="${esc(d.default || "https://…")}" spellcheck="false" autocomplete="off">${mal ? aviso("Esto no parece una dirección web: debe empezar con http:// o https://.") : ""}`;
    }
    default: return textoLibre(k, d, cur);
  }
}

/** Una fila: etiqueta legible (si la hay), nombre técnico chico, descripción en lenguaje llano y el control. */
export function filaEntrada(k: string, d: TemplateVar, c: CtxEntradas): string {
  const faltante = esFaltante(d, valorDe(k, d, c), c.secretos.includes(k));
  const titulo = d.etiqueta?.trim() || d.description || k;
  const ayudaTxt = d.etiqueta?.trim() && d.description ? `<span class="idesc">${esc(d.description)}</span>` : "";
  if (d.secret)
    return `<div class="irow ${faltante ? "miss" : ""}" data-entrada="${esc(k)}"><span class="ilabel">${esc(titulo)}<small>${esc(k)} · secreta</small>${ayudaTxt}</span><button class="btn sm" data-secret="${esc(k)}">${c.secretos.includes(k) ? "Cambiar" : "Definir"}</button><em>${c.secretos.includes(k) ? "guardada" : faltante ? "falta" : "sin definir"}</em></div>`;
  return `<div class="irow col ${faltante ? "miss" : ""}" data-entrada="${esc(k)}" data-tipo="${esc(tipoDe(d))}"><label class="ilabel" for="ent-${esc(k)}"><span>${esc(titulo)}</span><small>${esc(k)}${d.required ? " · obligatoria" : ""}</small>${ayudaTxt}</label>${controlEntrada(k, d, c)}</div>`;
}

/** Todas las entradas agrupadas: obligatorias primero, grupos plegables y «Avanzado» plegado. `abiertos`: lo que la persona abrió o cerró (por grupo). */
export function entradasHtml(vars: Record<string, TemplateVar>, c: CtxEntradas, plantilla: string, abiertos: Record<string, boolean> = {}): string {
  const grupos: GrupoEntradas[] = agruparEntradas(vars);
  return grupos.map(g => {
    const filas = g.items.map(([k, d]) => filaEntrada(k, d, c)).join("");
    if (!g.nombre) return `<div class="igrp-plano" data-grupo="">${filas}</div>`;
    const faltan = g.items.some(([k, d]) => esFaltante(d, valorDe(k, d, c), c.secretos.includes(k)));
    const id = `${plantilla}:${slugGrupo(g.nombre)}`, abierto = id in abiertos ? abiertos[id] : !g.plegado;
    return `<details class="igrp" data-grupo="${esc(slugGrupo(g.nombre))}" data-gid="${esc(id)}" ${abierto || faltan ? "open" : ""}><summary>${esc(g.nombre)}<small>${g.items.length}</small>${faltan ? `<em class="igrp-falta">falta</em>` : ""}</summary>${filas}</details>`;
  }).join("");
}

/** Entradas de conexión con un valor que no es una conexión: las que frenan la ejecución (el motor lo vuelve a comprobar). */
export function conexionesMalas(vars: Record<string, TemplateVar>, c: Pick<CtxEntradas, "valores" | "conexiones">): Array<{ nombre: string; mensaje: string }> {
  const out: Array<{ nombre: string; mensaje: string }> = [];
  for (const [k, d] of Object.entries(vars)) {
    if (d.secret || tipoDe(d) !== "conexion") continue;
    const r = revisarConexion(valorDe(k, d, c), d.clase ?? "texto", c.conexiones);
    if (r.estado === "mal") out.push({ nombre: k, mensaje: r.mensaje });
  }
  return out;
}
