/**
 * Runtimes LOCALES de modelos (Ollama, LM Studio, llama.cpp server, vLLM, KoboldCpp…) y su imagen local: módulo puro, sin VS Code.
 *  - Lista lo INSTALADO y lo CARGADO en memoria (Ollama: /api/tags + /api/ps; LM Studio: /api/v0/models; resto: /v1/models).
 *  - Detecta en este equipo (SOLO 127.0.0.1, puertos fijos, plazo corto): nada sale a internet.
 *  - Nunca recibe ni devuelve llaves; las rutas de programas solo se miran (existen o no), jamás se ejecutan aquí.
 * «Colibrí» y cualquier otro servidor que hable la API de OpenAI entra por el tipo genérico «servidor local compatible con OpenAI».
 */
import * as fs from "node:fs";
import type { Connection, ConnModel } from "../types";
import { esLoopback, ubicacionDe, runtimeDe, type Ubicacion } from "../ubicacion";

export type Fetcher = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Un modelo de un runtime local, tal como se muestra (los campos que el servidor no entrega quedan sin definir). */
export interface ModeloLocal { id: string; tamano?: number; cuant?: string; familia?: string; params?: string; contexto?: number; cargado?: boolean; vram?: number; expira?: string; tipo?: string }
export interface ListaLocal { instalados: ModeloLocal[]; cargados: ModeloLocal[]; /** instalados con la marca de cargado y los cargados primero */ todos: ModeloLocal[]; origen: "ollama" | "lmstudio" | "openai" }

const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined);
const str = (x: unknown): string | undefined => (typeof x === "string" && x.trim() ? x.trim() : undefined);
const arr = (x: unknown): Array<Record<string, unknown>> => (Array.isArray(x) ? x.filter((y): y is Record<string, unknown> => !!y && typeof y === "object") : []);
const MODELO_OK = /^[\w.:/@+-]{1,200}$/;

// ---------------------------------------------------------------- dónde corre (módulo puro compartido con el panel web: src/ubicacion.ts)
export { esLoopback, ubicacionDe, runtimeDe, type Ubicacion };
/** La dirección sin «/v1» final ni barras: la raíz del servidor (donde viven /api/tags y /api/v0). */
export const raizServidor = (base: string) => base.trim().replace(/\/+$/, "").replace(/\/v1$/, "");

// ---------------------------------------------------------------- parseo
/** Los cargados primero (por nombre dentro de cada grupo): así el modelo que ya está en memoria es el primero que se ofrece. */
export function cargadosPrimero<T extends { id: string; cargado?: boolean }>(ms: T[]): T[] {
  return [...ms].sort((a, b) => Number(!!b.cargado) - Number(!!a.cargado) || a.id.localeCompare(b.id));
}
const modeloOllama = (m: Record<string, unknown>): ModeloLocal | undefined => {
  const id = str(m.name) ?? str(m.model); if (!id || !MODELO_OK.test(id)) return undefined;
  const d = (m.details && typeof m.details === "object" ? m.details : {}) as Record<string, unknown>;
  return { id, tamano: num(m.size), cuant: str(d.quantization_level), familia: str(d.family), params: str(d.parameter_size), contexto: num(m.context_length) ?? num(d.context_length) };
};
/** GET /api/tags → los modelos instalados. */
export function parseOllamaTags(j: unknown): ModeloLocal[] {
  return arr((j as { models?: unknown } | undefined)?.models).map(modeloOllama).filter((m): m is ModeloLocal => !!m);
}
/** Ollama usa una fecha lejanísima (año 2300) para «no se descarga nunca»; aquí eso es «siempre». */
export const expiraTxt = (iso?: string): string | undefined => { if (!iso) return undefined; const t = Date.parse(iso); return Number.isNaN(t) ? undefined : t > Date.now() + 100 * 365 * 864e5 ? "siempre" : new Date(t).toISOString(); };
/** GET /api/ps → los modelos cargados ahora (con su VRAM y cuándo se descargan). */
export function parseOllamaPs(j: unknown): ModeloLocal[] {
  const out: ModeloLocal[] = [];
  for (const m of arr((j as { models?: unknown } | undefined)?.models)) { const b = modeloOllama(m); if (b) out.push({ ...b, cargado: true, vram: num(m.size_vram), expira: expiraTxt(str(m.expires_at)) }); }
  return out;
}
/** Une instalados y cargados: lo cargado se marca (con VRAM y expira), un cargado que no está en /api/tags se agrega, y los cargados van primero. */
export function unirOllama(tags: ModeloLocal[], ps: ModeloLocal[]): ListaLocal {
  const cargados = new Map(ps.map(m => [m.id, m]));
  const base: ModeloLocal[] = tags.map(m => { const c = cargados.get(m.id); return c ? { ...m, cargado: true, vram: c.vram, expira: c.expira, contexto: c.contexto ?? m.contexto } : { ...m, cargado: false }; });
  for (const c of ps) if (!base.some(m => m.id === c.id)) base.push(c);
  const todos = cargadosPrimero(base);
  return { instalados: tags, cargados: todos.filter(m => m.cargado), todos, origen: "ollama" };
}
/** GET /v1/models (OpenAI y compatibles: llama.cpp, vLLM, KoboldCpp, Colibrí si habla esa API…). El estado «cargado» NO se inventa: estos servidores no lo dicen. */
export function parseOpenAIModels(j: unknown): ModeloLocal[] {
  return arr((j as { data?: unknown } | undefined)?.data).map(m => { const id = str(m.id); return id && MODELO_OK.test(id) ? { id } : undefined; }).filter((m): m is ModeloLocal => !!m);
}
/** GET /api/v0/models de LM Studio: trae `state` ("loaded" | "not-loaded"), cuantización y contexto. */
export function parseLmStudio(j: unknown): ModeloLocal[] {
  return arr((j as { data?: unknown } | undefined)?.data).map(m => {
    const id = str(m.id); if (!id || !MODELO_OK.test(id)) return undefined;
    const estado = str(m.state);
    return { id, cuant: str(m.quantization), familia: str(m.arch), tipo: str(m.type), contexto: num(m.loaded_context_length) ?? num(m.max_context_length), ...(estado ? { cargado: estado === "loaded" } : {}) } as ModeloLocal;
  }).filter((m): m is ModeloLocal => !!m);
}

// ---------------------------------------------------------------- consultas (solo lectura, con plazo)
/** Un runtime que respondió con un error HTTP (el llamador decide cómo contarlo: 401/403 = clave). `detalle` es el texto que trajo el servidor, sin tratar. */
export class ErrorHttpLocal extends Error { constructor(readonly status: number, readonly detalle: string, ruta: string) { super(`el servidor respondió HTTP ${status} en ${ruta}`); this.name = "ErrorHttpLocal"; } }
const detalleDe = (j: unknown): string => { const e = (j as { error?: unknown } | undefined)?.error; return typeof e === "string" ? e : typeof (e as { message?: unknown } | undefined)?.message === "string" ? (e as { message: string }).message : ""; };
export interface OpcionesConsulta { fetch?: Fetcher; timeoutMs?: number; headers?: Record<string, string> }
async function leer(url: string, o: OpcionesConsulta): Promise<{ ok: boolean; status: number; j: unknown }> {
  const f: Fetcher = o.fetch ?? (fetch as unknown as Fetcher), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), o.timeoutMs ?? 4000);
  try { const r = await f(url, { signal: ctl.signal, headers: o.headers }); return { ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) }; }
  catch (e) { throw new Error(`no pude conectar con ${url.replace(/^(https?:\/\/[^/]+).*$/, "$1")} (${(e as Error).name === "AbortError" ? "sin respuesta a tiempo" : (e as Error).message.slice(0, 80)})`); }
  finally { clearTimeout(t); }
}
/** Ollama: instalados (/api/tags) y cargados (/api/ps). Si /api/ps falla pero /api/tags responde, se entrega la lista sin saber qué está cargado. */
export async function listarOllama(base: string, o: OpcionesConsulta = {}): Promise<ListaLocal> {
  const raiz = raizServidor(base), tags = await leer(`${raiz}/api/tags`, o);
  if (!tags.ok) throw new ErrorHttpLocal(tags.status, detalleDe(tags.j), "/api/tags");
  const ps = await leer(`${raiz}/api/ps`, o).catch(() => undefined);
  return unirOllama(parseOllamaTags(tags.j), ps?.ok ? parseOllamaPs(ps.j) : []);
}
/** LM Studio / llama.cpp / vLLM / KoboldCpp / cualquiera compatible: primero /api/v0/models (LM Studio, con estado), si no existe /v1/models. */
export async function listarCompatible(base: string, o: OpcionesConsulta = {}): Promise<ListaLocal> {
  const raiz = raizServidor(base);
  const lm = await leer(`${raiz}/api/v0/models`, o).catch(() => undefined);
  if (lm?.ok) { const ms = parseLmStudio(lm.j); if (ms.length || Array.isArray((lm.j as { data?: unknown }).data)) { const todos = cargadosPrimero(ms); return { instalados: ms, cargados: todos.filter(m => m.cargado), todos, origen: "lmstudio" }; } }
  const url = `${base.trim().replace(/\/+$/, "")}/models`;            // igual que siempre: «{base}/models» (la base ya trae /v1 cuando corresponde)
  const r = await leer(url, o);
  if (!r.ok) throw new ErrorHttpLocal(r.status, detalleDe(r.j), "/models");
  const ms = parseOpenAIModels(r.j).sort((x, y) => x.id.localeCompare(y.id)).slice(0, 300);
  return { instalados: ms, cargados: [], todos: ms, origen: "openai" };
}

/** De la lista del runtime a los modelos que guarda la conexión (los cargados primero; con lo que se sabe de cada uno). */
export function aModelosConexion(l: ListaLocal): ConnModel[] {
  return l.todos.map(m => ({ id: m.id, origin: "servicio" as const, ...(m.cargado !== undefined ? { cargado: m.cargado } : {}), ...(m.vram !== undefined ? { vram: m.vram } : {}), ...(m.expira ? { expira: m.expira } : {}), ...(m.tamano !== undefined ? { tamano: m.tamano } : {}), ...(m.cuant ? { cuant: m.cuant } : {}) }));
}

// ---------------------------------------------------------------- detección en este equipo
export interface RuntimeDetectado { tipo: "ollama" | "openai"; nombre: string; baseUrl: string; modelos: number; cargados: number }
export const SONDAS: Array<{ tipo: RuntimeDetectado["tipo"]; nombre: string; baseUrl: string }> = [
  { tipo: "ollama", nombre: "Ollama local", baseUrl: "http://127.0.0.1:11434/v1" },
  { tipo: "openai", nombre: "LM Studio local", baseUrl: "http://127.0.0.1:1234/v1" },
];
/** Prueba los puertos fijos de este equipo con un plazo corto. NO sale a internet (127.0.0.1 siempre) y no lleva credenciales. Los que no responden se omiten sin error. */
export async function detectarRuntimes(o: { fetch?: Fetcher; timeoutMs?: number } = {}): Promise<RuntimeDetectado[]> {
  const op = { fetch: o.fetch, timeoutMs: o.timeoutMs ?? 700 };
  const r = await Promise.all(SONDAS.map(async (s): Promise<RuntimeDetectado | undefined> => {
    try { const l = s.tipo === "ollama" ? await listarOllama(s.baseUrl, op) : await listarCompatible(s.baseUrl, op); return { ...s, modelos: l.todos.length, cargados: l.cargados.length }; } catch { return undefined; }
  }));
  return r.filter((x): x is RuntimeDetectado => !!x);
}
const mismoPuerto = (a: string, b: string) => { try { const x = new URL(a), y = new URL(b); return x.port === y.port && esLoopback(a) && esLoopback(b); } catch { return false; } };
/** De lo detectado, lo que todavía NO es una conexión (se compara el puerto en loopback). */
export function sugerirConexiones(detectados: RuntimeDetectado[], existentes: Array<Pick<Connection, "baseUrl">>): RuntimeDetectado[] {
  return detectados.filter(d => !existentes.some(c => c.baseUrl && mismoPuerto(c.baseUrl, d.baseUrl)));
}

// ---------------------------------------------------------------- imagen local (stable-diffusion.cpp)
export interface ArchivoImagenLocal { rol: "exe" | "modelo" | "llm" | "vae" | "server"; etiqueta: string; ruta: string; existe: boolean }
const esArchivo = (p: string) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
/** Los archivos configurados de una conexión de imagen local y si existen en disco (solo `stat`: no se ejecuta nada). El servidor es opcional: sin ruta no aparece. */
export function archivosImagenLocal(c: Pick<Connection, "imagenLocal">): ArchivoImagenLocal[] {
  const s = c.imagenLocal ?? { exe: "", model: "", llm: "", vae: "" };
  const filas: Array<[ArchivoImagenLocal["rol"], string, string | undefined, boolean]> = [["exe", "Programa sd-cli", s.exe, true], ["modelo", "Modelo de difusión", s.model, true], ["llm", "Modelo de texto", s.llm, true], ["vae", "VAE", s.vae, true], ["server", "sd-server (opcional)", s.server, false]];
  return filas.filter(([, , r, obl]) => obl || (r ?? "").trim()).map(([rol, etiqueta, r]) => ({ rol, etiqueta, ruta: (r ?? "").trim(), existe: !!(r ?? "").trim() && esArchivo((r ?? "").trim()) }));
}
