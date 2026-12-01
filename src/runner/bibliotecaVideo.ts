import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import type { Catalogo, Escena } from "./guion";

/**
 * BIBLIOTECA DE PLANTILLAS DE VIDEO — una biblioteca reutilizable (como las de código), pero para generación de video.
 * Guarda piezas que salieron bien (formato + parámetros + cuerpo + qué motor las renderiza), las busca según lo que pide la pieza y crece con
 * plantillas traídas de afuera. Sin red, sin IA: todo es determinista (mismo pedido + misma biblioteca = mismo orden).
 *
 * FORMATO `pradera.videoTpl/1`: un JSON por plantilla. El MOTOR es un texto libre («pradera-canvas» = el motor actual de Pradera; mañana
 * «remotion», «motion-canvas», «manim», «threejs»…): la biblioteca no ejecuta nada, solo describe y encuentra. El CUERPO dice cómo se usa:
 *   · `escena-pradera` (solo pradera-canvas): una escena del guion, compilable tal cual por validarGuion/compilarGuion;
 *   · `archivo`: ruta RELATIVA a un archivo de código/proyecto del motor ajeno (nunca absoluta ni con «..»);
 *   · `codigo`: el código inline (otro motor). Lo que viene de afuera es DATO: importarlo no lo ejecuta ni le da confianza.
 * PROCEDENCIA: quién la hizo (director | importada con URL y licencia | manual), fecha y hash del contenido (motor+parámetros+cuerpo; no incluye
 * nombre ni métricas). El hash sirve de dedupe: guardar dos veces lo mismo no duplica.
 * MÉTRICAS: usos, veces que pasó la hoja de contacto y último uso; alimentan el puntaje. Una plantilla importada siempre parte en cero (no se
 * cree el éxito que otra instalación dice haber tenido).
 *
 * CÓMO LA USARÍA EL DIRECTOR DE ARTE (cableado pendiente, otra instancia; no se edita director.ts desde aquí):
 *   1. Antes de escribir el guion: `const hits = buscarPlantillas({ texto: pedido, estilos: [estilo], aspecto, tiene: { imagenes: false }, motor: "pradera-canvas" })`
 *      y ofrecer al LLM las 3 primeras (nombre, descripción, parámetros con su defecto) como punto de partida, con `instanciarEscena(tpl, valores)`.
 *   2. Al armar el video: `registrarUsoVideo(idsUsados)` (anti-repetición: las usadas en los últimos N videos pierden puntaje).
 *   3. Tras la hoja de contacto, por cada escena buena: `guardarDesdeEscena(escena, resultadoHoja, { origen: "director", detalle: "corrida <id>" })`;
 *      solo guarda si la hoja pasó. Y `registrarUsoVideo(ids, { pasoHoja })` para alimentar las métricas de las que se reutilizaron.
 */

export const FORMATO_TPL = "pradera.videoTpl/1";
export const MOTOR_PRADERA = "pradera-canvas";
export const TIPOS_PARAM = ["texto", "numero", "booleano", "opciones", "lista", "objeto", "imagen", "color"] as const;
export type TipoParam = (typeof TIPOS_PARAM)[number];
export const ORIGENES = ["director", "importada", "manual"] as const;
export type Origen = (typeof ORIGENES)[number];

export interface ParametroTpl { clave: string; tipo: TipoParam; defecto?: unknown; opciones?: string[]; ayuda?: string }
export interface NecesidadesTpl { datos?: boolean; imagenes?: boolean; modelo3d?: boolean; audio?: boolean }
export type CuerpoTpl =
  | { tipo: "escena-pradera"; escena: Record<string, unknown> }
  | { tipo: "archivo"; ruta: string }
  | { tipo: "codigo"; lenguaje: string; codigo: string };
export interface ProcedenciaTpl { origen: Origen; detalle: string; fecha: string; hash: string; url?: string; licencia?: string }
export interface MetricasTpl { usos: number; pasoHoja: number; ultimoUso: string | null }
export interface PlantillaVideo {
  formato: typeof FORMATO_TPL; id: string; nombre: string; descripcion: string; motor: string;
  estilos: string[]; etiquetas: string[]; necesita: NecesidadesTpl; durTipica: number; aspectos: string[];
  parametros: ParametroTpl[]; cuerpo: CuerpoTpl; muestra?: string; procedencia: ProcedenciaTpl; metricas: MetricasTpl;
}

// ---------------------------------------------------------------- hash y validación
/** JSON con las claves ordenadas: mismo contenido = mismo texto, sin importar el orden en que se escribió. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().filter(k => (v as Record<string, unknown>)[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonico((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}
/** Huella del contenido que decide cómo se ve la pieza: motor, parámetros y cuerpo (no el nombre, las etiquetas ni las métricas). */
export const hashDe = (p: Pick<PlantillaVideo, "motor" | "parametros" | "cuerpo">): string =>
  crypto.createHash("sha256").update(canonico({ motor: p.motor, parametros: p.parametros, cuerpo: p.cuerpo })).digest("hex");

type Rec = Record<string, unknown>;
const esObj = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);
const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/, MOTOR_RE = /^[a-z0-9][a-z0-9-]{0,39}$/, CLAVE_RE = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/, ASPECTO_RE = /^\d{1,2}:\d{1,2}$/;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const rutaSegura = (r: string) => r.length > 0 && r.length <= 260 && !path.isAbsolute(r) && !/^[a-z]:/i.test(r) && !r.split(/[\\/]/).includes("..") && !r.includes("\0");

export interface ValidacionTpl { ok: boolean; errores: string[]; plantilla?: PlantillaVideo }
/** Valida una plantilla venida de donde sea (archivo, URL, el Director). Devuelve la versión normalizada; si falta el hash lo calcula, si no coincide es error. */
export function validarPlantilla(x: unknown): ValidacionTpl {
  const er: string[] = [];
  if (!esObj(x)) return { ok: false, errores: ["La plantilla no es un objeto JSON."] };
  if (x.formato !== FORMATO_TPL) er.push(`«formato» debe ser «${FORMATO_TPL}».`);
  const txt = (k: string, max: number, req = true): string => {
    const v = x[k];
    if (v === undefined && !req) return "";
    if (typeof v !== "string" || (req && !v.trim()) || v.length > max) er.push(`«${k}» debe ser un texto${req ? " no vacío" : ""} de hasta ${max} caracteres.`);
    return typeof v === "string" ? v : "";
  };
  const id = txt("id", 64); if (id && !ID_RE.test(id)) er.push("«id» solo admite minúsculas, dígitos, punto, guion y guion bajo (máx. 64).");
  const nombre = txt("nombre", 120), descripcion = txt("descripcion", 600, false);
  const motor = txt("motor", 40); if (motor && !MOTOR_RE.test(motor)) er.push("«motor» debe ser un nombre en minúsculas con guiones (p. ej. pradera-canvas, remotion).");
  const lista = (k: string, n: number, largo: number, normalizar: boolean): string[] => {
    const v = x[k]; if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > n || v.some(i => typeof i !== "string" || !i.trim() || i.length > largo)) { er.push(`«${k}» debe ser una lista de hasta ${n} textos (máx. ${largo} caracteres c/u).`); return []; }
    const t = (v as string[]).map(s => (normalizar ? norm(s) : s.trim())); return [...new Set(t)];
  };
  const estilos = lista("estilos", 30, 60, false), etiquetas = lista("etiquetas", 40, 40, true);
  const aspectos = lista("aspectos", 8, 8, false);
  if (!aspectos.length) er.push("«aspectos» debe traer al menos uno (p. ej. «9:16»).");
  for (const a of aspectos) if (!ASPECTO_RE.test(a)) er.push(`aspecto «${a}» no tiene forma «ancho:alto».`);
  const necesita: NecesidadesTpl = {};
  if (x.necesita !== undefined) {
    if (!esObj(x.necesita)) er.push("«necesita» debe ser un objeto.");
    else for (const k of ["datos", "imagenes", "modelo3d", "audio"] as const) {
      const v = (x.necesita as Rec)[k]; if (v === undefined) continue;
      if (typeof v !== "boolean") er.push(`«necesita.${k}» debe ser verdadero o falso.`); else necesita[k] = v;
    }
  }
  const durTipica = x.durTipica;
  if (typeof durTipica !== "number" || !(durTipica > 0) || durTipica > 600) er.push("«durTipica» debe ser un número de segundos entre 0 y 600.");
  // parámetros
  const parametros: ParametroTpl[] = [];
  if (!Array.isArray(x.parametros) || x.parametros.length > 50) er.push("«parametros» debe ser una lista de hasta 50 elementos.");
  else {
    const vistas = new Set<string>();
    x.parametros.forEach((p, i) => {
      if (!esObj(p)) return void er.push(`parametros[${i}] no es un objeto.`);
      const clave = p.clave, tipo = p.tipo;
      if (typeof clave !== "string" || !CLAVE_RE.test(clave)) return void er.push(`parametros[${i}].clave no es un nombre válido.`);
      if (vistas.has(clave)) er.push(`parametros: «${clave}» está repetido.`); vistas.add(clave);
      if (!(TIPOS_PARAM as readonly unknown[]).includes(tipo)) return void er.push(`parametros[${clave}].tipo «${String(tipo)}» no existe (${TIPOS_PARAM.join(", ")}).`);
      const par: ParametroTpl = { clave, tipo: tipo as TipoParam };
      if (p.defecto !== undefined) par.defecto = p.defecto;
      if (typeof p.ayuda === "string") par.ayuda = p.ayuda.slice(0, 200);
      if (tipo === "opciones") {
        if (!Array.isArray(p.opciones) || !p.opciones.length || p.opciones.some(o => typeof o !== "string")) er.push(`parametros[${clave}] de tipo «opciones» necesita la lista «opciones».`);
        else { par.opciones = p.opciones as string[]; if (par.defecto !== undefined && !par.opciones.includes(par.defecto as string)) er.push(`parametros[${clave}].defecto no está entre sus opciones.`); }
      }
      parametros.push(par);
    });
  }
  // cuerpo
  let cuerpo: CuerpoTpl | undefined;
  const c = x.cuerpo;
  if (!esObj(c)) er.push("«cuerpo» debe ser un objeto.");
  else if (c.tipo === "escena-pradera") {
    if (motor !== MOTOR_PRADERA) er.push(`un cuerpo «escena-pradera» solo lo renderiza el motor «${MOTOR_PRADERA}».`);
    if (!esObj(c.escena) || typeof c.escena.formato !== "string" || !esObj(c.escena.datos)) er.push("cuerpo.escena debe ser una escena del guion (con «formato» y «datos»).");
    else cuerpo = { tipo: "escena-pradera", escena: c.escena };
  } else if (c.tipo === "archivo") {
    if (typeof c.ruta !== "string" || !rutaSegura(c.ruta)) er.push("cuerpo.ruta debe ser una ruta relativa, sin «..» ni unidad.");
    else cuerpo = { tipo: "archivo", ruta: c.ruta };
  } else if (c.tipo === "codigo") {
    if (typeof c.lenguaje !== "string" || !c.lenguaje.trim() || c.lenguaje.length > 20 || typeof c.codigo !== "string" || !c.codigo.trim() || c.codigo.length > 200_000) er.push("cuerpo de tipo «codigo» necesita «lenguaje» (≤20) y «codigo» no vacío (≤200.000 caracteres).");
    else cuerpo = { tipo: "codigo", lenguaje: c.lenguaje.trim(), codigo: c.codigo };
  } else er.push("cuerpo.tipo debe ser «escena-pradera», «archivo» o «codigo».");
  if (x.muestra !== undefined && (typeof x.muestra !== "string" || x.muestra.length > 300)) er.push("«muestra» debe ser un texto de hasta 300 caracteres (ruta o URL de la miniatura).");
  // procedencia
  const pr = x.procedencia;
  let procedencia: ProcedenciaTpl | undefined;
  if (!esObj(pr)) er.push("«procedencia» debe ser un objeto.");
  else {
    const { origen, detalle, fecha, url, licencia } = pr;
    if (!(ORIGENES as readonly unknown[]).includes(origen)) er.push(`procedencia.origen debe ser ${ORIGENES.join(", ")}.`);
    if (typeof detalle !== "string" || !detalle.trim() || detalle.length > 300) er.push("procedencia.detalle debe decir de dónde viene (≤300 caracteres).");
    if (typeof fecha !== "string" || Number.isNaN(Date.parse(fecha))) er.push("procedencia.fecha debe ser una fecha ISO.");
    if (origen === "importada" && (typeof url !== "string" || !/^https?:\/\//i.test(url) || typeof licencia !== "string" || !licencia.trim())) er.push("una plantilla importada necesita procedencia.url (http/https) y procedencia.licencia.");
    if (url !== undefined && (typeof url !== "string" || url.length > 500)) er.push("procedencia.url inválida.");
    if (licencia !== undefined && (typeof licencia !== "string" || licencia.length > 200)) er.push("procedencia.licencia inválida.");
    procedencia = { origen: origen as Origen, detalle: String(detalle ?? ""), fecha: String(fecha ?? ""), hash: typeof pr.hash === "string" ? pr.hash : "", ...(typeof url === "string" ? { url } : {}), ...(typeof licencia === "string" ? { licencia } : {}) };
  }
  // métricas
  let metricas: MetricasTpl = { usos: 0, pasoHoja: 0, ultimoUso: null };
  if (x.metricas !== undefined) {
    const m = x.metricas;
    if (!esObj(m) || !Number.isInteger(m.usos) || (m.usos as number) < 0 || !Number.isInteger(m.pasoHoja) || (m.pasoHoja as number) < 0 || (m.pasoHoja as number) > (m.usos as number) || (m.ultimoUso !== null && (typeof m.ultimoUso !== "string" || Number.isNaN(Date.parse(m.ultimoUso)))))
      er.push("«metricas» debe traer usos y pasoHoja enteros (pasoHoja ≤ usos) y ultimoUso (fecha o null).");
    else metricas = { usos: m.usos as number, pasoHoja: m.pasoHoja as number, ultimoUso: m.ultimoUso as string | null };
  }
  if (er.length || !cuerpo || !procedencia) return { ok: false, errores: er };
  const hash = hashDe({ motor, parametros, cuerpo });
  if (procedencia.hash && procedencia.hash !== hash) return { ok: false, errores: ["procedencia.hash no coincide con el contenido (motor, parámetros y cuerpo): la plantilla se alteró."] };
  procedencia.hash = hash;
  const plantilla: PlantillaVideo = { formato: FORMATO_TPL, id, nombre, descripcion, motor, estilos, etiquetas, necesita, durTipica: durTipica as number, aspectos, parametros, cuerpo, ...(typeof x.muestra === "string" ? { muestra: x.muestra } : {}), procedencia, metricas };
  return { ok: true, errores: [], plantilla };
}

// ---------------------------------------------------------------- búsqueda (pura)
export interface PedidoBusqueda {
  /** Texto libre de lo que pide la pieza («anuncio de oferta con cuenta regresiva»). */
  texto?: string; etiquetas?: string[]; estilos?: string[]; motor?: string; aspecto?: string;
  /** Lo que la pieza TIENE a mano: con `imagenes: false` se descartan las plantillas que necesitan imágenes. Lo no dicho no filtra. */
  tiene?: NecesidadesTpl;
  /** Cuántos de los últimos videos cuentan para la anti-repetición (por defecto 5). */
  ultimosN?: number; limite?: number;
}
export interface Hit { plantilla: PlantillaVideo; puntaje: number; razones: string[] }
export const ULTIMOS_N = 5, PENA_REPETICION = 6, HISTORIAL_MAX = 50;
const tokens = (s: string) => [...new Set(norm(s).split(/[^a-z0-9]+/).filter(t => t.length >= 3))];
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Puntaje determinista. `historial`: ids usados por video, del más reciente al más antiguo. Función pura: no toca disco. */
export function buscar(todas: PlantillaVideo[], pedido: PedidoBusqueda, historial: string[][] = []): Hit[] {
  const N = Math.max(0, pedido.ultimosN ?? ULTIMOS_N);
  const etiq = (pedido.etiquetas ?? []).map(norm), estil = (pedido.estilos ?? []).map(norm), toks = tokens(pedido.texto ?? "");
  const hayCriterio = etiq.length + estil.length + toks.length > 0;
  const hits: Hit[] = [];
  for (const p of todas) {
    if (pedido.motor && p.motor !== pedido.motor) continue;
    if (pedido.aspecto && !p.aspectos.includes(pedido.aspecto)) continue;
    if (pedido.tiene && (["datos", "imagenes", "modelo3d", "audio"] as const).some(k => p.necesita[k] && pedido.tiene![k] === false)) continue;
    const razones: string[] = []; let rel = 0;
    const etP = new Set(p.etiquetas.map(norm)), esP = p.estilos.map(norm);
    for (const e of etiq) if (etP.has(e)) { rel += 3; razones.push(`etiqueta «${e}» +3`); }
    for (const e of estil) if (esP.includes(e)) { rel += 4; razones.push(`estilo «${e}» +4`); }
    const cuerpoTxt = norm(`${p.nombre} ${p.descripcion}`);
    for (const t of toks) {
      if ([...etP].some(e => e === t || e.split(/[^a-z0-9]+/).includes(t))) { rel += 2; razones.push(`texto «${t}» en etiquetas +2`); }
      else if (cuerpoTxt.includes(t)) { rel += 1; razones.push(`texto «${t}» en nombre/descripción +1`); }
    }
    if (hayCriterio && rel === 0) continue;
    const exito = 5 * (p.metricas.pasoHoja + 1) / (p.metricas.usos + 2) + 0.1 * Math.min(p.metricas.pasoHoja, 10);
    razones.push(`éxito (${p.metricas.pasoHoja}/${p.metricas.usos} hojas) +${r2(exito)}`);
    let pena = 0;
    for (let i = 0; i < Math.min(N, historial.length); i++) if (historial[i].includes(p.id)) pena += PENA_REPETICION * (N - i) / N;
    if (pena) razones.push(`usada en los últimos ${N} videos −${r2(pena)}`);
    hits.push({ plantilla: p, puntaje: r2(rel + exito - pena), razones });
  }
  hits.sort((a, b) => b.puntaje - a.puntaje || (a.plantilla.id < b.plantilla.id ? -1 : 1));
  return pedido.limite ? hits.slice(0, pedido.limite) : hits;
}

/** La escena lista para el guion: los parámetros pisan `datos` (los que no se dan quedan con su valor por defecto). Solo cuerpos «escena-pradera». */
export function instanciarEscena(p: PlantillaVideo, valores: Rec = {}): Escena {
  if (p.cuerpo.tipo !== "escena-pradera") throw new Error(`La plantilla «${p.id}» es del motor «${p.motor}»: no es una escena de Pradera.`);
  const base = JSON.parse(JSON.stringify(p.cuerpo.escena)) as Escena;
  for (const par of p.parametros) {
    const v = valores[par.clave] !== undefined ? valores[par.clave] : par.defecto;
    if (v !== undefined) base.datos[par.clave] = v;
  }
  return base;
}

// ---------------------------------------------------------------- almacén en disco
interface Indice { version: 1; items: Record<string, { hash: string; motor: string; nombre: string }>; historial: string[][] }
export type ResultadoHoja = { ok: boolean } | { metricas: { ok: boolean } };
const hojaOk = (r: ResultadoHoja | undefined): boolean => !!r && ("metricas" in r ? r.metricas?.ok === true : (r as { ok: boolean }).ok === true);
export interface GuardarRes { guardada: boolean; id?: string; duplicada?: boolean; motivo?: string; errores?: string[] }
export interface ProcedenciaEntrada { origen: Origen; detalle: string; url?: string; licencia?: string }
export interface OpcionesDesdeEscena { id?: string; nombre?: string; descripcion?: string; etiquetas?: string[]; estilos?: string[]; aspectos?: string[]; muestra?: string; durTipica?: number }

/** Escritura atómica: archivo temporal en la misma carpeta + rename (un corte a la mitad nunca deja un JSON a medias). */
export function escribirAtomico(archivo: string, contenido: string | Uint8Array): void {
  const tmp = `${archivo}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try { fs.writeFileSync(tmp, contenido, typeof contenido === "string" ? "utf8" : undefined); fs.renameSync(tmp, archivo); }
  catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* nada */ } throw e; }
}

export class BibliotecaVideo {
  constructor(readonly dir: string, private ahora: () => Date = () => new Date()) {}
  private ruta = (id: string) => path.join(this.dir, `${id}.json`);
  private get rutaIndice() { return path.join(this.dir, "indice.json"); }

  /** Todas las plantillas válidas del disco (las dañadas o alteradas se ignoran). */
  listar(): PlantillaVideo[] {
    if (!fs.existsSync(this.dir)) return [];
    const out: PlantillaVideo[] = [];
    for (const f of fs.readdirSync(this.dir).filter(x => x.endsWith(".json") && x !== "indice.json").sort()) {
      try { const v = validarPlantilla(JSON.parse(fs.readFileSync(path.join(this.dir, f), "utf8"))); if (v.ok && v.plantilla!.id + ".json" === f) out.push(v.plantilla!); } catch { /* archivo dañado: se ignora */ }
    }
    return out;
  }
  obtener(id: string): PlantillaVideo | undefined { return ID_RE.test(id) ? this.listar().find(p => p.id === id) : undefined; }

  private indice(todas = this.listar()): Indice {
    let ind: Indice | null = null;
    try { const j = JSON.parse(fs.readFileSync(this.rutaIndice, "utf8")); if (j?.version === 1 && esObj(j.items) && Array.isArray(j.historial)) ind = j; } catch { /* se reconstruye */ }
    const ids = todas.map(p => p.id).sort().join("|");
    if (ind && Object.keys(ind.items).sort().join("|") === ids) return ind;
    const nuevo: Indice = { version: 1, items: {}, historial: ind?.historial ?? [] };
    for (const p of todas) nuevo.items[p.id] = { hash: p.procedencia.hash, motor: p.motor, nombre: p.nombre };
    this.escribirIndice(nuevo);
    return nuevo;
  }
  private escribirIndice(ind: Indice) { fs.mkdirSync(this.dir, { recursive: true }); escribirAtomico(this.rutaIndice, JSON.stringify(ind, null, 2)); }

  /** Guarda (o reconoce) una plantilla. Mismo hash = no se duplica; mismo id con otro contenido = id nuevo. Las métricas siempre parten en cero. */
  guardar(x: unknown): GuardarRes {
    const v = validarPlantilla(x);
    if (!v.ok) return { guardada: false, motivo: "formato inválido", errores: v.errores };
    const p: PlantillaVideo = { ...v.plantilla!, metricas: { usos: 0, pasoHoja: 0, ultimoUso: null } };
    const todas = this.listar(), ind = this.indice(todas);
    const igual = Object.entries(ind.items).find(([, it]) => it.hash === p.procedencia.hash);
    if (igual) return { guardada: false, duplicada: true, id: igual[0], motivo: "ya existe una plantilla con el mismo contenido" };
    if (ind.items[p.id]) p.id = `${p.id}-${p.procedencia.hash.slice(0, 6)}`;
    if (ind.items[p.id]) return { guardada: false, motivo: "id en uso", errores: [`el id «${p.id}» ya existe`] };
    fs.mkdirSync(this.dir, { recursive: true });
    escribirAtomico(this.ruta(p.id), JSON.stringify(p, null, 2));
    ind.items[p.id] = { hash: p.procedencia.hash, motor: p.motor, nombre: p.nombre };
    this.escribirIndice(ind);
    return { guardada: true, id: p.id };
  }

  buscarPlantillas(pedido: PedidoBusqueda): Hit[] { const t = this.listar(); return buscar(t, pedido, this.indice(t).historial); }

  /** Guarda una escena que salió bien como plantilla. Solo si la hoja de contacto la aprobó; si no, no escribe nada. */
  guardarDesdeEscena(escena: Escena, resultadoHoja: ResultadoHoja | undefined, procedencia: ProcedenciaEntrada, o: OpcionesDesdeEscena = {}): GuardarRes {
    if (!hojaOk(resultadoHoja)) return { guardada: false, motivo: "la escena no pasó la hoja de contacto: no se guarda" };
    if (!esObj(escena) || typeof escena.formato !== "string" || !esObj(escena.datos)) return { guardada: false, motivo: "escena inválida", errores: ["la escena necesita «formato» y «datos»"] };
    const copia = JSON.parse(JSON.stringify(escena)) as Escena;
    const parametros: ParametroTpl[] = Object.entries(copia.datos).filter(([k]) => CLAVE_RE.test(k)).map(([clave, defecto]) => ({ clave, tipo: tipoDe(clave, defecto), defecto }));
    const datosTxt = JSON.stringify(copia.datos);
    const necesita: NecesidadesTpl = {};
    if (/"imagen"|\.(png|jpe?g|webp)"/i.test(datosTxt)) necesita.imagenes = true;
    if (parametros.some(p => /^(valores|serie|series|etiquetas|periodos)$/.test(p.clave))) necesita.datos = true;
    const estilo = typeof copia.estilo === "string" ? copia.estilo : undefined;
    const hash = hashDe({ motor: MOTOR_PRADERA, parametros, cuerpo: { tipo: "escena-pradera", escena: copia as unknown as Rec } });
    const plantilla: PlantillaVideo = {
      formato: FORMATO_TPL, id: o.id ?? `${ID_RE.test(norm(copia.formato)) ? norm(copia.formato) : "escena"}-${hash.slice(0, 8)}`,
      nombre: o.nombre ?? `Escena «${copia.formato}»${estilo ? ` · ${estilo}` : ""}`, descripcion: o.descripcion ?? `Escena «${copia.formato}» aprobada por la hoja de contacto (${procedencia.detalle}).`,
      motor: MOTOR_PRADERA, estilos: [...new Set([...(o.estilos ?? []), ...(estilo ? [estilo] : [])])], etiquetas: [...new Set([copia.formato, ...(o.etiquetas ?? [])])],
      necesita, durTipica: o.durTipica ?? (typeof copia.dur === "number" && copia.dur > 0 ? copia.dur : 4), aspectos: o.aspectos ?? ["9:16"], parametros,
      cuerpo: { tipo: "escena-pradera", escena: copia as unknown as Rec }, ...(o.muestra ? { muestra: o.muestra } : {}),
      procedencia: { origen: procedencia.origen, detalle: procedencia.detalle, fecha: this.ahora().toISOString(), hash, ...(procedencia.url ? { url: procedencia.url } : {}), ...(procedencia.licencia ? { licencia: procedencia.licencia } : {}) },
      metricas: { usos: 0, pasoHoja: 0, ultimoUso: null },
    };
    return this.guardar(plantilla);
  }

  /**
   * Anota que un video se armó con estas plantillas (anti-repetición + métricas). `pasoHoja` solo si ya se sabe el resultado de la hoja.
   * Ids que no existen se ignoran. El historial se corta en HISTORIAL_MAX videos.
   */
  registrarUsoVideo(ids: string[], o: { pasoHoja?: boolean } = {}): void {
    const todas = this.listar(), ind = this.indice(todas), vistos = [...new Set(ids)].filter(id => todas.some(p => p.id === id));
    if (!vistos.length) return;
    const t = this.ahora().toISOString();
    for (const id of vistos) {
      const p = todas.find(x => x.id === id)!;
      p.metricas = { usos: p.metricas.usos + 1, pasoHoja: p.metricas.pasoHoja + (o.pasoHoja ? 1 : 0), ultimoUso: t };
      escribirAtomico(this.ruta(id), JSON.stringify(p, null, 2));
    }
    ind.historial = [vistos, ...ind.historial].slice(0, HISTORIAL_MAX);
    this.escribirIndice(ind);
  }

  /** Texto JSON de una plantilla para llevársela a otra instalación. */
  exportar(id: string): string { const p = this.obtener(id); if (!p) throw new Error(`No existe la plantilla «${id}».`); return JSON.stringify(p, null, 2); }
  /** Importa el texto de un .json (una plantilla, o una lista). Nada se ejecuta; las métricas parten en cero. */
  importar(texto: string): { guardadas: string[]; duplicadas: string[]; errores: string[] } {
    const r = { guardadas: [] as string[], duplicadas: [] as string[], errores: [] as string[] };
    let j: unknown; try { j = JSON.parse(texto); } catch { r.errores.push("El archivo no es un JSON válido."); return r; }
    (Array.isArray(j) ? j : [j]).forEach((x, i) => {
      const g = this.guardar(x);
      if (g.guardada) r.guardadas.push(g.id!); else if (g.duplicada) r.duplicadas.push(g.id!); else r.errores.push(`#${i + 1}: ${(g.errores ?? [g.motivo]).join(" ")}`);
    });
    return r;
  }
  /** Siembra las plantillas de Pradera (idempotente por hash). */
  sembrar(cat: Catalogo): { nuevas: number; existentes: number } {
    let nuevas = 0, existentes = 0;
    for (const p of plantillasSemilla(cat, this.ahora().toISOString())) { const g = this.guardar(p); if (g.guardada) nuevas++; else if (g.duplicada) existentes++; }
    return { nuevas, existentes };
  }
}

function tipoDe(clave: string, v: unknown): TipoParam {
  if (typeof v === "number") return "numero";
  if (typeof v === "boolean") return "booleano";
  if (Array.isArray(v)) return "lista";
  if (esObj(v)) return "objeto";
  if (typeof v === "string" && (clave === "imagen" || /\.(png|jpe?g|webp)$/i.test(v))) return "imagen";
  return "texto";
}

// ---------------------------------------------------------------- semilla: formatos de Pradera
/** Formatos del catálogo que se siembran como primeras plantillas (los que más se reusan en anuncios, datos y marca). */
export const FORMATOS_SEMILLA = ["gancho", "dato", "antes-despues", "oferta", "lista", "cta", "grafico-barras", "testimonio", "carrusel", "titular"] as const;
const TIPO_CAMPO: Record<string, TipoParam> = { texto: "texto", numero: "numero", opciones: "opciones", lista: "lista", objeto: "objeto", imagen: "imagen", booleano: "booleano", json: "objeto" };
export const PROCEDENCIA_SEMILLA = "Pradera, hecha a mano";

/** Convierte formatos del catálogo en plantillas «pradera-canvas». La procedencia es «Pradera, hecha a mano»; el cuerpo es la escena de ejemplo del formato. */
export function plantillasSemilla(cat: Catalogo, fecha = new Date().toISOString()): PlantillaVideo[] {
  const out: PlantillaVideo[] = [];
  for (const id of FORMATOS_SEMILLA) {
    const f = cat.formatos[id]; if (!f) continue;
    const nativos = Object.values(cat.estilos).filter(e => e.formatoNativo === id);
    const parametros: ParametroTpl[] = f.campos.filter(c => CLAVE_RE.test(c.clave)).map(c => {
      const defecto = f.ejemplo[c.clave] !== undefined ? f.ejemplo[c.clave] : c.ejemplo;
      return { clave: c.clave, tipo: TIPO_CAMPO[c.tipo] ?? "texto", ...(defecto !== undefined ? { defecto } : {}), ...(c.tipo === "opciones" && c.opciones?.length ? { opciones: c.opciones } : {}), ...(c.ayuda ? { ayuda: c.ayuda.slice(0, 200) } : {}) };
    });
    const escena = { formato: id, dur: f.durTipica === "auto" ? "auto" : f.durTipica, datos: f.ejemplo };
    const necesita: NecesidadesTpl = {};
    if (f.campos.some(c => c.tipo === "imagen")) necesita.imagenes = true;
    if (f.campos.some(c => ["valores", "serie", "series", "periodos"].includes(c.clave))) necesita.datos = true;
    const aspectos = nativos.length ? [...new Set(nativos.flatMap(e => e.aspectos))] : ["9:16"];
    const cuerpo: CuerpoTpl = { tipo: "escena-pradera", escena };
    out.push({
      formato: FORMATO_TPL, id: `pradera-${id}`, nombre: f.nombre, descripcion: f.descripcion, motor: MOTOR_PRADERA, estilos: nativos.map(e => e.id),
      etiquetas: [...new Set([id, ...f.usos, ...f.redes].map(norm))], necesita, durTipica: f.durTipica === "auto" ? Math.max(f.durMin, 4) : f.durTipica, aspectos, parametros, cuerpo,
      procedencia: { origen: "manual", detalle: PROCEDENCIA_SEMILLA, fecha, hash: hashDe({ motor: MOTOR_PRADERA, parametros, cuerpo }) }, metricas: { usos: 0, pasoHoja: 0, ultimoUso: null },
    });
  }
  return out;
}

// ---------------------------------------------------------------- API de módulo (la que cablea el Director)
let activa: BibliotecaVideo | undefined;
/** Fija la carpeta de la biblioteca (globalStorage/biblioteca-video). */
export function usarBiblioteca(dir: string): BibliotecaVideo { activa = new BibliotecaVideo(dir); return activa; }
const bib = () => { if (!activa) throw new Error("La biblioteca de video no está iniciada (usarBiblioteca)."); return activa; };
export const buscarPlantillas = (pedido: PedidoBusqueda): Hit[] => bib().buscarPlantillas(pedido);
export const guardarDesdeEscena = (escena: Escena, resultadoHoja: ResultadoHoja | undefined, procedencia: ProcedenciaEntrada, o?: OpcionesDesdeEscena): GuardarRes => bib().guardarDesdeEscena(escena, resultadoHoja, procedencia, o);
export const registrarUsoVideo = (ids: string[], o?: { pasoHoja?: boolean }): void => bib().registrarUsoVideo(ids, o);
