/**
 * VARIABLES GLOBALES de Pradera (0.22.0) y el formulario de datos del agente (bloque ```pedir).
 *
 * Una variable global la usan TODOS los bots y plantillas como {{global.NOMBRE}} (las de una sola plantilla o un solo bot viven en las entradas `vars`, como siempre).
 *  - No secretas: su valor vive en el estado global del IDE (la IA lo puede ver: lo necesita para armar el flujo).
 *  - Secretas: su valor vive SOLO en SecretStorage; nunca pasan por un prompt, la conversación, la memoria, un registro ni el historial. La IA solo sabe que existen.
 *  - Atadas a un sitio (`sitio`): el motor solo las entrega a tarjetas http, web o navegador cuyo destino es ese dominio o un subdominio. Así una página maliciosa leída por un bot no
 *    puede hacer que una clave viaje a otro lado.
 *
 * Este archivo no importa `vscode` (solo tipos): lo carga también el contrato del agente, que va en el webview.
 */
import type { ExtensionContext } from "vscode";

export const NOMBRE_VAR = /^[A-Z][A-Z0-9_]{1,40}$/;
export type Alcance = "global" | "bot" | "plantilla";
export type TipoCampo = "texto" | "url" | "numero" | "lista" | "si_no";
export const TIPOS_CAMPO: readonly TipoCampo[] = ["texto", "url", "numero", "lista", "si_no"];
export const MAX_CAMPOS = 12;

export interface CampoPedido {
  nombre: string; etiqueta: string; tipo: TipoCampo; secreto: boolean; alcance: Alcance;
  ejemplo?: string; opciones?: string[]; obligatorio: boolean; sitio?: string;
}
export interface PedirPedido { motivo: string; campos: CampoPedido[] }

const recorta = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

/** Dominio puro de un `sitio` escrito por la persona o la IA: «example.com», «https://app.example.com/x» → «app.example.com». Vacío si no sirve. */
export function normalizarSitio(v: unknown): string {
  let s = recorta(v, 200).toLowerCase(); if (!s) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) { try { s = new URL(s).hostname; } catch { return ""; } }
  s = s.replace(/^\*\./, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s) ? s : "";
}
/** ¿El host es `sitio` o un subdominio suyo? «example.com.evil.test» y «xexample.com» NO calzan. */
export function hostCalza(host: string, sitio: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, ""), s = normalizarSitio(sitio);
  return !!h && !!s && (h === s || h.endsWith("." + s));
}
export function hostDe(url: string): string { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } }

/** Valida el bloque ```pedir del agente. Nunca acepta más de 12 campos ni nombres que no sean MAYÚSCULAS_CON_GUION. */
export function validarPedir(j: unknown): { ok: true; pedido: PedirPedido } | { ok: false; error: string } {
  if (!j || typeof j !== "object" || Array.isArray(j)) return { ok: false, error: "el bloque pedir debe ser un objeto {motivo, campos}" };
  const o = j as Record<string, unknown>;
  if (!Array.isArray(o.campos) || !o.campos.length) return { ok: false, error: "el bloque pedir necesita una lista «campos» con al menos un dato" };
  if (o.campos.length > MAX_CAMPOS) return { ok: false, error: `el bloque pedir admite como máximo ${MAX_CAMPOS} campos (llegaron ${o.campos.length})` };
  const campos: CampoPedido[] = [], vistos = new Set<string>();
  for (const [i, raw] of o.campos.entries()) {
    if (!raw || typeof raw !== "object") return { ok: false, error: `el campo ${i + 1} del bloque pedir no es un objeto` };
    const c = raw as Record<string, unknown>, nombre = recorta(c.nombre, 60);
    if (!NOMBRE_VAR.test(nombre)) return { ok: false, error: `el nombre «${nombre}» del campo ${i + 1} no sirve: usa MAYÚSCULAS, números y guion bajo (empieza con letra; entre 2 y 41 caracteres), por ejemplo MI_APP_URL` };
    if (vistos.has(nombre)) return { ok: false, error: `el campo «${nombre}» está repetido en el bloque pedir` };
    vistos.add(nombre);
    const tipo = (c.tipo === undefined || c.tipo === "" ? "texto" : String(c.tipo)) as TipoCampo;
    if (!TIPOS_CAMPO.includes(tipo)) return { ok: false, error: `el tipo «${String(c.tipo)}» del campo «${nombre}» no existe (texto, url, numero, lista o si_no)` };
    const alcance = (c.alcance === undefined || c.alcance === "" ? "global" : String(c.alcance)) as Alcance;
    if (!["global", "bot", "plantilla"].includes(alcance)) return { ok: false, error: `el alcance «${String(c.alcance)}» del campo «${nombre}» no existe (global, bot o plantilla)` };
    const opciones = Array.isArray(c.opciones) ? c.opciones.map(x => recorta(x, 80)).filter(Boolean).slice(0, 30) : undefined;
    if (tipo === "lista" && !opciones?.length) return { ok: false, error: `el campo «${nombre}» es de tipo lista y necesita «opciones»` };
    const secreto = c.secreto === true || c.secreto === "true";
    if (secreto && (tipo === "lista" || tipo === "si_no")) return { ok: false, error: `el campo «${nombre}» no puede ser secreto con tipo ${tipo}` };
    let sitio: string | undefined;
    if (c.sitio !== undefined && c.sitio !== "") { sitio = normalizarSitio(c.sitio); if (!sitio) return { ok: false, error: `el sitio «${recorta(c.sitio, 60)}» del campo «${nombre}» no es un dominio válido (por ejemplo example.com)` }; }
    campos.push({ nombre, etiqueta: recorta(c.etiqueta, 80) || nombre, tipo, secreto, alcance, ejemplo: recorta(c.ejemplo, 120) || undefined, opciones, obligatorio: c.obligatorio !== false, sitio });
  }
  return { ok: true, pedido: { motivo: recorta(o.motivo, 400), campos } };
}
/** Un valor escrito en el formulario, comprobado contra su campo. Devuelve el valor limpio o el motivo. */
export function validarValor(c: CampoPedido, raw: unknown): { ok: true; valor: string } | { ok: false; error: string } {
  const v = typeof raw === "string" ? raw : raw == null ? "" : String(raw);
  if (!v.trim()) return c.obligatorio ? { ok: false, error: `Falta «${c.etiqueta}».` } : { ok: true, valor: "" };
  if (v.length > 4000) return { ok: false, error: `«${c.etiqueta}» es demasiado largo.` };
  if (c.tipo === "numero" && !(Number.isFinite(Number(v.trim())))) return { ok: false, error: `«${c.etiqueta}» debe ser un número.` };
  if (c.tipo === "url") { try { const u = new URL(v.trim()); if (!/^https?:$/.test(u.protocol)) throw new Error("x"); } catch { return { ok: false, error: `«${c.etiqueta}» debe ser una dirección que empiece con http:// o https://.` }; } }
  if (c.tipo === "lista" && !c.opciones?.includes(v)) return { ok: false, error: `«${c.etiqueta}»: elige una de las opciones.` };
  if (c.tipo === "si_no" && !["si", "no"].includes(v)) return { ok: false, error: `«${c.etiqueta}» debe ser sí o no.` };
  return { ok: true, valor: c.secreto ? v : v.trim() };
}

// ---------------------------------------------------------------- referencias {{global.X}} / {{vars.X}} dentro de una plantilla
const REF_GLOBAL = /\{\{\s*global\.([A-Za-z_][\w-]*)/g;
/** Nombres de las variables globales que usa una plantilla (en cualquier campo de cualquier flujo). */
export function globalesUsadas(t: unknown): string[] {
  const out = new Set<string>();
  for (const m of JSON.stringify(t ?? null).matchAll(REF_GLOBAL)) out.add(m[1]);
  return [...out].sort();
}
/** Las globales que la plantilla usa y todavía no existen. */
export function globalesFaltantes(t: unknown, existentes: Iterable<string>): string[] { const have = new Set(existentes); return globalesUsadas(t).filter(n => !have.has(n)); }
/** Referencias `vars.X` / `global.X` de un paso (texto plano de su JSON). */
export function referencias(stepJson: string): Array<{ raiz: "vars" | "global"; nombre: string }> {
  const out: Array<{ raiz: "vars" | "global"; nombre: string }> = [], seen = new Set<string>();
  for (const m of stepJson.matchAll(/\{\{\s*(vars|global)\.([A-Za-z_][\w-]*)/g)) { const k = `${m[1]}.${m[2]}`; if (!seen.has(k)) { seen.add(k); out.push({ raiz: m[1] as "vars" | "global", nombre: m[2] }); } }
  return out;
}
export const mensajeFaltan = (n: string[]) => `Esta plantilla usa ${n.length === 1 ? "la variable global" : "las variables globales"} ${n.map(x => `«${x}»`).join(", ")} que no ${n.length === 1 ? "existe" : "existen"}. Créa${n.length === 1 ? "la" : "las"} en Tools y MCP → Variables (o pídele al agente que te las pida con el formulario).`;

// ---------------------------------------------------------------- almacenamiento
export interface VarGlobal { nombre: string; secreto: boolean; sitio?: string; etiqueta?: string; valor?: string; creada?: string }
interface Registro { secreto: boolean; sitio?: string; etiqueta?: string; valor?: string; creada?: string }
/** Dato que esperaba una plantilla o un bot que todavía no existe: se aplica cuando la persona asigna la plantilla a un bot. */
export interface Pendiente { nombre: string; secreto: boolean; sitio?: string; etiqueta?: string; valor?: string; alcance: "bot" | "plantilla"; plantilla?: string; creada: string }
export interface Resuelto { valores: Record<string, string>; secretas: string[]; sitios: Record<string, string>; valoresSecretos: string[] }

type Ctx = Pick<ExtensionContext, "globalState" | "secrets">;
export class GlobalVars {
  private cbs: Array<() => void> = [];
  constructor(private ctx: Ctx) {}
  onChange(cb: () => void) { this.cbs.push(cb); }
  private fire() { for (const c of this.cbs) { try { c(); } catch { /* un oyente roto no frena el guardado */ } } }
  private get reg(): Record<string, Registro> { return this.ctx.globalState.get<Record<string, Registro>>("globalVars", {}); }
  private secretKey(n: string) { return `pradera:global:${n}`; }
  private pendKey(n: string) { return `pradera:pendiente:${n}`; }

  /** Todas las globales. De una secreta NO se devuelve el valor: solo que existe. */
  list(): VarGlobal[] { return Object.entries(this.reg).map(([nombre, r]) => ({ nombre, secreto: r.secreto, sitio: r.sitio, etiqueta: r.etiqueta, creada: r.creada, ...(r.secreto ? {} : { valor: r.valor ?? "" }) })).sort((a, b) => a.nombre.localeCompare(b.nombre)); }
  get(nombre: string): VarGlobal | undefined { return this.list().find(v => v.nombre === nombre); }
  has(nombre: string) { return Object.prototype.hasOwnProperty.call(this.reg, nombre); }
  names(): string[] { return Object.keys(this.reg); }

  async set(nombre: string, d: { valor: string; secreto: boolean; sitio?: string; etiqueta?: string }): Promise<void> {
    if (!NOMBRE_VAR.test(nombre)) throw new Error(`El nombre «${nombre}» no sirve: usa MAYÚSCULAS, números y guion bajo (por ejemplo MI_APP_URL).`);
    const sitio = d.sitio ? normalizarSitio(d.sitio) : "";
    if (d.sitio && !sitio) throw new Error(`El sitio «${d.sitio}» no es un dominio válido (por ejemplo example.com).`);
    const prev = this.reg[nombre];
    const next: Registro = { secreto: d.secreto, ...(sitio ? { sitio } : {}), ...(d.etiqueta ? { etiqueta: d.etiqueta.slice(0, 80) } : {}), creada: prev?.creada ?? new Date().toISOString() };
    if (d.secreto) await this.ctx.secrets.store(this.secretKey(nombre), d.valor); else { next.valor = d.valor; await this.ctx.secrets.delete(this.secretKey(nombre)); }
    await this.ctx.globalState.update("globalVars", { ...this.reg, [nombre]: next });
    this.fire();
  }
  /** Cambia solo el sitio (o la etiqueta) de una variable, sin tocar su valor: así una secreta se edita sin volver a escribirla. */
  async actualizarMeta(nombre: string, d: { sitio?: string; etiqueta?: string }): Promise<void> {
    const prev = this.reg[nombre]; if (!prev) throw new Error(`La variable «${nombre}» no existe.`);
    const sitio = d.sitio ? normalizarSitio(d.sitio) : "";
    if (d.sitio && !sitio) throw new Error(`El sitio «${d.sitio}» no es un dominio válido (por ejemplo example.com).`);
    const { sitio: _s, ...rest } = prev;
    await this.ctx.globalState.update("globalVars", { ...this.reg, [nombre]: { ...rest, ...(sitio ? { sitio } : {}), ...(d.etiqueta !== undefined ? { etiqueta: d.etiqueta.slice(0, 80) } : {}) } });
    this.fire();
  }
  async remove(nombre: string): Promise<void> {
    const { [nombre]: _, ...rest } = this.reg;
    await this.ctx.secrets.delete(this.secretKey(nombre));
    await this.ctx.globalState.update("globalVars", rest);
    this.fire();
  }
  /** Los valores listos para el motor: todas las globales (las secretas leídas de SecretStorage), cuáles son secretas y a qué sitio están atadas. */
  async resolve(): Promise<Resuelto> {
    const out: Resuelto = { valores: {}, secretas: [], sitios: {}, valoresSecretos: [] };
    for (const [n, r] of Object.entries(this.reg)) {
      if (r.sitio) out.sitios[`global.${n}`] = r.sitio;
      if (r.secreto) { out.secretas.push(n); const s = await this.ctx.secrets.get(this.secretKey(n)); if (s) { out.valores[n] = s; out.valoresSecretos.push(s); } }
      else out.valores[n] = r.valor ?? "";
    }
    return out;
  }
  async valoresSecretos(): Promise<string[]> { return (await this.resolve()).valoresSecretos; }
  /** Todos los secretos que Pradera guarda en el cofre para variables (globales y pendientes): para ocultarlos de lo que sale hacia la IA o a un registro. */
  async todosLosSecretos(): Promise<string[]> {
    const out = await this.valoresSecretos();
    for (const p of this.pendientes) if (p.secreto) { const s = await this.leerSecretoPendiente(p.nombre); if (s) out.push(s); }
    return out;
  }

  // ---- pendientes (alcance bot/plantilla cuando la plantilla aún no existe)
  get pendientes(): Pendiente[] { return this.ctx.globalState.get<Pendiente[]>("pendingVars", []); }
  async guardarPendiente(p: Omit<Pendiente, "creada"> & { valorSecreto?: string }): Promise<void> {
    const { valorSecreto, ...rest } = p;
    const sitio = rest.sitio ? normalizarSitio(rest.sitio) : "";
    const item: Pendiente = { ...rest, ...(sitio ? { sitio } : { sitio: undefined }), creada: new Date().toISOString() };
    if (rest.secreto) { await this.ctx.secrets.store(this.pendKey(rest.nombre), valorSecreto ?? ""); delete item.valor; }
    await this.ctx.globalState.update("pendingVars", [...this.pendientes.filter(x => x.nombre !== rest.nombre), item]);
    this.fire();
  }
  async leerSecretoPendiente(nombre: string): Promise<string | undefined> { return this.ctx.secrets.get(this.pendKey(nombre)); }
  async quitarPendiente(nombre: string): Promise<void> {
    await this.ctx.secrets.delete(this.pendKey(nombre));
    await this.ctx.globalState.update("pendingVars", this.pendientes.filter(x => x.nombre !== nombre));
    this.fire();
  }
}
