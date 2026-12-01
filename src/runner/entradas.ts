/**
 * Entradas OBLIGATORIAS de una plantilla (0.23.3): `TemplateVar.required`. Módulo puro (sin VS Code) que usan el motor (antes de partir) y las pruebas.
 * Una entrada obligatoria está vacía si su valor final (el del bot o, si no tiene, el de fábrica) es nada o solo espacios.
 */
import type { FlowTemplate, TemplateVar, TipoEntrada, ClaseConexion, Connection } from "../types";
import { vocesDisponibles } from "../voces";

export interface EntradaFaltante { nombre: string; descripcion?: string }
/** Las entradas obligatorias sin valor, en el orden en que la plantilla las declara. `valores` = lo ya resuelto (plantilla + bot). Las secretas las pide el propio motor al resolverlas. */
export function entradasFaltantes(tpl: Pick<FlowTemplate, "vars">, valores: Record<string, string | null | undefined>): EntradaFaltante[] {
  const out: EntradaFaltante[] = [];
  for (const [k, d] of Object.entries(tpl.vars ?? {})) {
    if (!d || d.required !== true || d.secret) continue;
    const v = valores[k];
    if (v === undefined || v === null || String(v).trim() === "") out.push({ nombre: k, ...(d.description ? { descripcion: d.description } : {}) });
  }
  return out;
}
/** El aviso en palabras llanas: qué entrada falta y dónde escribirla. */
export function avisoFalta(f: EntradaFaltante, bot: string, mas = 0): string {
  return `Falta la entrada «${f.nombre}»${f.descripcion ? ` (${f.descripcion.slice(0, 90)})` : ""}${mas ? ` y ${mas} más` : ""}: escríbela en el panel de ${bot} → Entradas y vuelve a ejecutar. El flujo no partió, así que no se gastó nada.`;
}
/** Un error del motor que ya trae a qué entrada hay que ir (el panel lo usa para abrir el panel del bot en esa entrada). */
export class ErrorEntrada extends Error { constructor(msg: string, readonly entrada: string) { super(msg); this.name = "ErrorEntrada"; } }


// ================================================================ 0.24.1 · «Falta: X» solo para lo obligatorio
/**
 * Causa de «Falta: ELEVEN» en una entrada opcional (0.23.3): el panel marcaba como faltante TODA entrada no secreta sin valor y sin `default`, aunque la plantilla
 * definiera qué hacer cuando está vacía («vacío = música generada por Pradera»). Una entrada es faltante solo si es `required` (o un secreto sin guardar: el motor lo pide al ejecutar y sin él no parte).
 * `valor` = lo que escribió la persona o, si no hay, el de fábrica.
 */
export function esFaltante(d: Pick<TemplateVar, "required" | "secret">, valor: string | null | undefined, secretoGuardado = false): boolean {
  if (d.secret) return d.required !== false && !secretoGuardado;          // un secreto sin guardar SIEMPRE frena (el motor lo pide al ejecutar y sin él no parte), salvo que la plantilla diga required:false
  return d.required === true && String(valor ?? "").trim() === "";
}

// ================================================================ 0.24.1 · tipos
export const TIPOS_ENTRADA: readonly TipoEntrada[] = ["texto", "texto-largo", "numero", "si-no", "opcion", "conexion", "voz", "voces", "modelo", "cuenta", "perfil-navegador", "carpeta", "archivo", "url", "pagina-meta", "base-de-datos"];
export const CLASES_CONEXION: readonly ClaseConexion[] = ["texto", "voz", "musica", "imagen", "eleven"];
export const tipoDe = (d?: Pick<TemplateVar, "tipo"> | null): TipoEntrada => (d?.tipo && TIPOS_ENTRADA.includes(d.tipo) ? d.tipo : "texto");
/** Tipos que apuntan a algo que ya existe en Pradera (conexión, cuenta, perfil…): nadie debería escribirlos a mano. */
export const TIPOS_DE_REFERENCIA: readonly TipoEntrada[] = ["conexion", "voz", "modelo", "cuenta", "perfil-navegador", "pagina-meta", "base-de-datos"];
/** Grupos de fábrica del panel, en el orden en que se muestran («Avanzado» va siempre al final y plegado). */
export const GRUPOS_ORDEN = ["Fuentes", "Voz y música", "Publicación", "Avanzado"] as const;

type ConexionMin = Pick<Connection, "id" | "name"> & Partial<Pick<Connection, "kind" | "voices" | "savedVoices" | "models" | "voice" | "model">>;
const tipoConexion = (c: ConexionMin): "texto" | "voz" | "elevenlabs" | "imagen" | "imagenlocal" => (c.kind === "voice" ? "voz" : c.kind === "elevenlabs" ? "elevenlabs" : c.kind === "image" ? "imagen" : c.kind === "imagelocal" ? "imagenlocal" : "texto");
/** ¿Esta conexión sirve para esa clase? voz = narra (OpenAI o ElevenLabs) · musica y eleven = ElevenLabs · imagen · texto. */
export function esDeClase(c: ConexionMin, clase: ClaseConexion): boolean {
  const k = tipoConexion(c);
  return clase === "voz" ? k === "voz" || k === "elevenlabs" : clase === "musica" || clase === "eleven" ? k === "elevenlabs" : clase === "imagen" ? k === "imagen" : k === "texto";
}
export const conexionesDeClase = <T extends ConexionMin>(cs: readonly T[], clase: ClaseConexion): T[] => cs.filter(c => esDeClase(c, clase));
/** «una conexión …» según la clase, para los avisos. */
export const NOMBRE_CLASE: Record<ClaseConexion, string> = { texto: "de IA de texto", voz: "de voz", musica: "de ElevenLabs", imagen: "de imágenes", eleven: "de ElevenLabs" };
/** El rótulo de la opción vacía de una lista según el tipo (la plantilla puede fijar el suyo con `vacio`). */
export function rotuloVacio(d: TemplateVar): string {
  if (d.vacio?.trim()) return d.vacio.trim();
  const t = tipoDe(d);
  return t === "voz" ? "La de la conexión" : t === "conexion" ? (d.clase === "voz" ? "La voz del equipo" : d.clase === "musica" ? "Música generada por Pradera" : d.clase === "imagen" ? "Ninguna" : "La de siempre")
    : t === "modelo" ? "El de la conexión" : t === "cuenta" ? "La única de ese servicio" : t === "pagina-meta" ? "La única de la cuenta" : t === "base-de-datos" ? "La de Pradera" : t === "perfil-navegador" ? "Ninguno" : "—";
}

/** ¿Se ve como el id de una voz (p. ej. de ElevenLabs: 20 letras y números mezclados)? Se mira primero si es una voz conocida de alguna conexión. */
export function pareceIdDeVoz(v: string, cs: readonly ConexionMin[] = []): boolean {
  const t = v.trim(); if (!t) return false;
  if (cs.some(c => vocesDisponibles(c).some(x => x.id === t))) return true;
  return /^(?=.*[A-Z])(?=.*[a-z0-9])[A-Za-z0-9]{18,24}$/.test(t);
}
export type RevisionConexion =
  | { estado: "vacio" } | { estado: "plantilla" }
  | { estado: "ok"; id: string } | { estado: "nombre"; id: string }
  | { estado: "mal"; motivo: "voz" | "otra-clase" | "desconocida"; mensaje: string };
/**
 * Revisa el valor de una entrada de tipo `conexion`: vacío (vale: la plantilla define qué pasa), una conexión de esa clase por id o por nombre, o algo que NO es una conexión
 * (el caso real: el id de una VOZ de ElevenLabs escrito donde iba la conexión) con una explicación concreta.
 */
export function revisarConexion(valor: string | null | undefined, clase: ClaseConexion, cs: readonly ConexionMin[]): RevisionConexion {
  const v = String(valor ?? "").trim();
  if (!v) return { estado: "vacio" };
  if (v.includes("{{")) return { estado: "plantilla" };            // {{global.X}}: se resuelve al ejecutar
  const norm = (x: string) => x.trim().toLowerCase();
  const porId = cs.find(c => c.id === v), porNombre = porId ? undefined : cs.filter(c => norm(c.name) === norm(v));
  const c = porId ?? (porNombre?.length === 1 ? porNombre[0] : undefined);
  if (c) {
    if (esDeClase(c, clase)) return { estado: porId ? "ok" : "nombre", id: c.id };
    const k = tipoConexion(c);
    return { estado: "mal", motivo: "otra-clase", mensaje: `«${c.name}» es una conexión ${k === "texto" ? "de IA de texto" : k === "voz" ? "de voz" : k === "imagen" ? "de imágenes" : "de ElevenLabs"} y aquí va una ${NOMBRE_CLASE[clase]}: elige otra de la lista.` };
  }
  if (pareceIdDeVoz(v, cs)) return { estado: "mal", motivo: "voz", mensaje: "Esto parece el id de una voz, no una conexión: elige la conexión aquí y la voz en el campo de abajo." };
  return { estado: "mal", motivo: "desconocida", mensaje: `«${v.length > 40 ? v.slice(0, 37) + "…" : v}» no corresponde a ninguna conexión ${NOMBRE_CLASE[clase]}: elige una de la lista.` };
}
/** Si un id de voz quedó guardado por error en su entrada de conexión, propone repararlo solo cuando la voz identifica una única conexión y no pisa otra voz elegida. */
export function reparacionConexionVoz(nombre: string, d: TemplateVar, valor: string | null | undefined, vars: Record<string, TemplateVar>, valores: Record<string, string | null | undefined>, cs: readonly ConexionMin[]): { conexion: string; entradaVoz: string; voz: string; nombreConexion: string; nombreVoz: string } | undefined {
  const voz = String(valor ?? "").trim(), entradaVoz = Object.entries(vars).find(([, v]) => v.tipo === "voz" && v.de === nombre);
  if (tipoDe(d) !== "conexion" || d.clase !== "voz" || !voz || !entradaVoz) return undefined;
  const [key, def] = entradaVoz, vozActual = String(valores[key] ?? def.default ?? "").trim();
  if (vozActual && vozActual !== voz) return undefined;
  const eleven = cs.filter(c => c.kind === "elevenlabs"), conocidas = eleven.filter(c => vocesDisponibles(c).some(v => v.id === voz));
  const candidatas = conocidas.length ? conocidas : pareceIdDeVoz(voz, cs) && eleven.length === 1 ? eleven : [];
  if (candidatas.length !== 1) return undefined;
  return { conexion: candidatas[0].id, entradaVoz: key, voz, nombreConexion: candidatas[0].name, nombreVoz: vocesDisponibles(candidatas[0]).find(v => v.id === voz)?.name ?? voz };
}
export interface ProblemaEntrada { nombre: string; mensaje: string }
/**
 * Antes de ejecutar: cada entrada `conexion` con valor debe ser una conexión real de su clase. Devuelve los valores con el NOMBRE cambiado por el id (si la persona escribió el nombre)
 * y los problemas; con un problema el flujo no parte (si no, la tarjeta de video usaba la voz del equipo en silencio o fallaba mucho más adelante).
 */
export function revisarConexiones(tpl: Pick<FlowTemplate, "vars">, valores: Record<string, string>, cs: readonly ConexionMin[]): { valores: Record<string, string>; problemas: ProblemaEntrada[] } {
  const out = { ...valores }, problemas: ProblemaEntrada[] = [];
  for (const [k, d] of Object.entries(tpl.vars ?? {})) {
    if (!d || d.secret || tipoDe(d) !== "conexion") continue;
    const r = revisarConexion(valores[k], d.clase ?? "texto", cs);
    if (r.estado === "nombre") out[k] = r.id; else if (r.estado === "mal") problemas.push({ nombre: k, mensaje: r.mensaje });
  }
  return { valores: out, problemas };
}
export function avisoConexion(p: ProblemaEntrada, etiqueta: string | undefined, bot: string, mas = 0): string {
  return `La entrada «${etiqueta || p.nombre}» (${p.nombre}) no tiene una conexión válida${mas ? ` (y ${mas} más)` : ""}: ${p.mensaje} Corrígela en el panel de ${bot} → Entradas y vuelve a ejecutar. El flujo no partió, así que no se gastó nada ni se usó otra voz en silencio.`;
}

// ================================================================ 0.24.1 · agrupar y ordenar
export interface GrupoEntradas { nombre: string; plegado: boolean; items: Array<[string, TemplateVar]> }
/**
 * Cómo se muestran las entradas en el panel del bot: las obligatorias primero (arriba, sin grupo, abiertas), luego los grupos en el orden de GRUPOS_ORDEN (los propios de la plantilla
 * van antes de «Avanzado») y «Avanzado» siempre plegado. Dentro de cada grupo manda `orden` y, si falta, el de la plantilla. Una entrada `avanzada` sin grupo va a «Avanzado».
 */
export function agruparEntradas(vars: Record<string, TemplateVar>): GrupoEntradas[] {
  const todas = Object.entries(vars).map(([k, d], i) => ({ k, d, i }));
  const esOblig = (x: { d: TemplateVar }) => x.d.required === true && !x.d.avanzada;
  const oblig = todas.filter(esOblig), resto = todas.filter(x => !esOblig(x));
  const nombreDe = (x: { d: TemplateVar }) => (x.d.grupo?.trim() || (x.d.avanzada ? "Avanzado" : ""));
  const cmp = (a: { d: TemplateVar; i: number }, b: { d: TemplateVar; i: number }) => (a.d.orden ?? 1e6) - (b.d.orden ?? 1e6) || a.i - b.i;
  const porGrupo = new Map<string, typeof resto>();
  for (const x of resto) { const g = nombreDe(x); (porGrupo.get(g) ?? porGrupo.set(g, []).get(g)!).push(x); }
  const base = GRUPOS_ORDEN as readonly string[];
  const peso = (g: string) => (g === "" ? -1 : g === "Avanzado" ? 1e3 : base.indexOf(g) >= 0 ? base.indexOf(g) : 100);
  const out: GrupoEntradas[] = [];
  if (oblig.length) out.push({ nombre: "", plegado: false, items: oblig.sort(cmp).map(x => [x.k, x.d] as [string, TemplateVar]) });
  const orden = [...porGrupo.keys()].map((g, i) => ({ g, i })).sort((a, b) => peso(a.g) - peso(b.g) || a.i - b.i);
  for (const { g } of orden) out.push({ nombre: g, plegado: g === "Avanzado", items: porGrupo.get(g)!.sort(cmp).map(x => [x.k, x.d] as [string, TemplateVar]) });
  return out;
}

// ================================================================ 0.24.1 · validar las declaraciones de tipo (validateFlow)
const corto = (v: unknown, max = 60) => typeof v === "string" && v.length <= max && !/[\u0000-\u001f]/.test(v);
/** El primer problema de cómo una plantilla declara el tipo de una entrada, o null. `servicios` = los ids de servicio de cuenta válidos (se pasan para que este módulo siga puro). */
export function problemaDeTipo(k: string, d: TemplateVar, vars: Record<string, TemplateVar>, servicios: readonly string[]): string | null {
  const e = `la entrada "${k}"`;
  if (d.tipo !== undefined && !TIPOS_ENTRADA.includes(d.tipo as TipoEntrada)) return `el tipo de ${e} no existe: usa ${TIPOS_ENTRADA.join(" · ")}`;
  for (const c of ["etiqueta", "grupo", "vacio"] as const) if (d[c] !== undefined && (!corto(d[c]) || !String(d[c]).trim())) return `"${c}" de ${e} debe ser un texto corto (hasta 60 caracteres, sin saltos de línea)`;
  if (d.orden !== undefined && (typeof d.orden !== "number" || !Number.isFinite(d.orden))) return `"orden" de ${e} debe ser un número`;
  if (d.avanzada !== undefined && typeof d.avanzada !== "boolean") return `"avanzada" de ${e} debe ser true o false`;
  const t = tipoDe(d);
  if (d.secret && d.tipo !== undefined && d.tipo !== "texto") return `${e} es secreta: no lleva tipo (solo "texto")`;
  if (t === "opcion") {
    if (!Array.isArray(d.opciones) || !d.opciones.length) return `${e} es de tipo "opcion": falta "opciones" (una lista con las alternativas)`;
    const vistos = new Set<string>();
    for (const o of d.opciones) { const v = typeof o === "string" ? o : o && typeof o === "object" ? (o as { valor?: unknown }).valor : undefined; if (typeof v !== "string" || !v.trim() || !corto(v, 120)) return `cada opción de ${e} es un texto o {"valor","etiqueta"}`; if (vistos.has(v)) return `la opción "${v}" de ${e} está repetida`; vistos.add(v); }
  } else if (d.opciones !== undefined) return `"opciones" solo va en entradas de tipo "opcion" (${e})`;
  if (t === "conexion" && !CLASES_CONEXION.includes(d.clase as ClaseConexion)) return `${e} es de tipo "conexion": falta "clase" (${CLASES_CONEXION.join(" · ")})`;
  if (d.clase !== undefined && t !== "conexion") return `"clase" solo va en entradas de tipo "conexion" (${e})`;
  if ((t === "voz" || t === "voces") && !d.de) return `${e} es de tipo "${t}": falta "de" (el nombre de la entrada de conexión de la que salen las voces)`;
  if (t === "cuenta" && (typeof d.servicio !== "string" || !servicios.includes(d.servicio))) return `${e} es de tipo "cuenta": "servicio" debe ser uno de ${servicios.join(" · ")}`;
  for (const c of ["de", "mismaQue"] as const) {
    if (d[c] === undefined) continue;
    if (c === "de" && t !== "voz" && t !== "voces" && t !== "modelo" && t !== "pagina-meta") return `"de" solo va en entradas de tipo "voz", "voces", "modelo" o "pagina-meta" (${e})`;
    if (c === "mismaQue" && t !== "conexion") return `"mismaQue" solo va en entradas de tipo "conexion" (${e})`;
    const o = vars[String(d[c])];
    if (!o || d[c] === k) return `"${c}" de ${e} debe nombrar OTRA entrada de la plantilla`;
    const to = tipoDe(o);
    if (c === "mismaQue" && to !== "conexion") return `"mismaQue" de ${e} debe apuntar a una entrada de tipo "conexion"`;
    if (c === "de" && t === "pagina-meta" && to !== "cuenta") return `"de" de ${e} debe apuntar a una entrada de tipo "cuenta"`;
    if (c === "de" && t !== "pagina-meta" && to !== "conexion") return `"de" de ${e} debe apuntar a una entrada de tipo "conexion"`;
  }
  return null;
}

// ================================================================ 0.24.1 · migrar las plantillas ya instaladas
/** Los campos de presentación que una plantilla de fábrica puede traer y una instalada recibe (junto con `required`). */
export const CAMPOS_META: readonly (keyof TemplateVar)[] = ["tipo", "etiqueta", "grupo", "orden", "opciones", "clase", "de", "servicio", "vacio", "mismaQue", "avanzada"];
/**
 * Le pasa a las entradas de una plantilla INSTALADA lo nuevo de la de fábrica: `required`, el tipo, la etiqueta, el grupo… Reglas: nunca pisa un campo que la instalada ya tenga
 * (si la persona lo fijó, manda lo suyo), nunca toca el valor por defecto ni las entradas que la de fábrica no declara, y la descripción solo se renueva si la plantilla instalada
 * está sin editar (`sinEditar`: su versión no pasó la de fábrica; el editor sube la versión al guardar) y todavía no tenía etiqueta (no se había migrado). Devuelve null si no hay nada que cambiar.
 */
export function migrarEntradas(instaladas: Record<string, TemplateVar> | undefined, fabrica: Record<string, TemplateVar> | undefined, sinEditar: boolean): Record<string, TemplateVar> | null {
  if (!instaladas || !fabrica) return null;
  let cambio = false;
  const out: Record<string, TemplateVar> = {};
  for (const [k, d] of Object.entries(instaladas)) {
    const f = fabrica[k];
    if (!f) { out[k] = d; continue; }
    const n: TemplateVar = { ...d };
    if (n.required === undefined && f.required !== undefined) { n.required = f.required; cambio = true; }
    for (const c of CAMPOS_META) if (n[c] === undefined && f[c] !== undefined) { (n as Record<string, unknown>)[c] = structuredClone(f[c]); cambio = true; }
    if (sinEditar && d.etiqueta === undefined && f.etiqueta !== undefined && f.description && f.description !== d.description) { n.description = f.description; cambio = true; }
    out[k] = n;
  }
  return cambio ? out : null;
}
