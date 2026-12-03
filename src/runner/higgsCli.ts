/**
 * HIGGSFIELD por su HERRAMIENTA OFICIAL DE TERMINAL (`higgsfield`, paquete npm @higgsfield/cli; el alias `hf` no se busca porque choca con la CLI de Hugging Face).
 * Módulo puro: sin VS Code ni red propia; el ejecutor de procesos, el sistema de archivos y la descarga se inyectan (pruebas con dobles).
 *
 * Contrato medido (CLI 1.2.2): `generate create <modelo> --param valor… --wait --json` imprime `[ {id, job_type, status, result_url, params} ]`;
 * `generate cost <modelo> …mismos parámetros` devuelve `{"credits": N}` sin gastar; `account status --json` da saldo y plan (e imprime el CORREO: nunca se guarda ni se muestra);
 * `--start-image` acepta el id de un trabajo anterior o una ruta local (no una URL).
 * Seguridad: los argumentos viajan como ARREGLO (nunca una cadena con shell): el prompt no pasa por ningún intérprete. En Windows el binario es un `.cmd` de npm: se resuelve al
 * ejecutable nativo que trae el paquete (o a `node` + su script), jamás con `shell:true`. No se lee el token ni la carpeta de credenciales de la herramienta.
 *
 * TOPE DE PLATA (créditos = dinero de la persona): por corrida y por día. La reserva es SÍNCRONA (comprobar + sumar, sin await en medio) y ocurre ANTES de la primera espera de la
 * generación, con un precio previo conservador; el contador de la corrida es UN objeto que viaja por referencia a todo subflujo. Se devuelve solo si la generación falla SIN cobro
 * posible (parámetros, sesión, saldo): ante una falla ambigua se conserva.
 */
import * as nodePath from "node:path";
import { descargarClip, type HiggsFetch } from "./higgsfield";

export type TipoGen = "imagen" | "video" | "voz" | "musica";
export type CodigoCli = "sin_binario" | "sin_sesion" | "sin_espacio" | "parametros" | "saldo" | "contenido" | "tiempo" | "fallo" | "descarga" | "tope";
/** Error con motivo en español y un código para decidir (el llamador sigue sin ese material con cualquiera de ellos). */
export class HiggsCliError extends Error {
  constructor(public codigo: CodigoCli, mensaje: string, /** Id del trabajo ya creado en Higgsfield (si lo hubo): el gasto ocurrió aunque falle lo que sigue. */ public id?: string) { super(mensaje); this.name = "HiggsCliError"; }
}
export const MSG_INSTALAR = "Higgsfield no está disponible: instala @higgsfield/cli e inicia sesión con `higgsfield auth login`.";
export const MSG_ESPACIO = "Higgsfield no tiene un espacio de trabajo elegido: corre `higgsfield workspace list` y luego `higgsfield workspace set <id>`.";

// ---------- valores de fábrica
export const CLI_CREDITOS_POR_CORRIDA = 8;
export const CLI_CREDITOS_POR_DIA = 30;
export const CLI_ESPERA_MS = 20 * 60_000;
/** Modelos baratos por defecto y de «calidad: publicar». Parámetros verificados con `model get` (CLI 1.2.2). */
export const PERFILES: Record<"normal" | "publicar", Record<"imagen" | "video", { modelo: string; params: Record<string, string | number> }>> = {
  normal: { imagen: { modelo: "z_image", params: { aspect_ratio: "9:16" } }, video: { modelo: "seedance_2_0_mini", params: { aspect_ratio: "9:16", resolution: "480p", duration: 5 } } },
  publicar: { imagen: { modelo: "nano_banana_pro", params: { aspect_ratio: "9:16", resolution: "2k" } }, video: { modelo: "kling3_0_turbo", params: { aspect_ratio: "9:16", resolution: "1080p", duration: 5 } } },
};
/** Precio previo (créditos) de lo que se mide en `generate cost`: se RESERVA antes de la primera espera y luego se ajusta al costo real. Lo desconocido reserva alto a propósito. */
const PRECIO_PREVIO: Record<string, number> = { z_image: 0.15, nano_banana_pro: 2, seedance_2_0_mini: 2.5, kling3_0_turbo: 10 };
const RESERVA_DESCONOCIDA: Record<TipoGen, number> = { imagen: 2, video: 10, voz: 1, musica: 5 };
export function precioPrevio(tipo: TipoGen, modelo: string, params: Params = {}): number {
  const base = PRECIO_PREVIO[modelo]; if (base === undefined) return RESERVA_DESCONOCIDA[tipo];
  // Los precios medidos son de 5 s: un clip más largo cuesta proporcional (kling3_0 std 10 s = 20); la resolución no baja el precio, así que se reserva lo medido.
  const dur = Number(params.duration); return tipo === "video" && Number.isFinite(dur) && dur > 5 ? Math.round(base * (dur / 5) * 100) / 100 : base;
}

export type Params = Record<string, string | number | boolean | undefined>;
/** Modelo y parámetros por defecto de un tipo (calidad «publicar» = modelos de pieza final). Solo imagen y video tienen perfil; voz y música llegan con sus parámetros. */
export function perfilGen(tipo: "imagen" | "video", calidad: unknown): { modelo: string; params: Record<string, string | number> } {
  const p = PERFILES[/^publicar$/i.test(String(calidad ?? "").trim()) ? "publicar" : "normal"][tipo]; return { modelo: p.modelo, params: { ...p.params } };
}
export interface ResProc { codigo: number | null; salida: string; error: string; /** El proceso no terminó a tiempo y se cortó. */ agotado?: boolean }
export type Ejecutor = (exe: string, args: string[], o: { timeoutMs: number }) => Promise<ResProc>;
export interface EntornoBin { plataforma: string; path: string; existe(f: string): boolean; leer(f: string): string | undefined }
export interface Binario { exe: string; prefijo: string[] }

/** Resuelve el binario por PATH, sin rutas de ningún equipo. Windows: `higgsfield.cmd` (shim de npm) → ejecutable nativo del paquete, o `node` + script; nunca el `.cmd` ni un shell. */
export function resolverBinario(env: EntornoBin): Binario | undefined {
  const win = env.plataforma === "win32", p = win ? nodePath.win32 : nodePath.posix, dirs = env.path.split(win ? ";" : ":").map(d => d.trim().replace(/^"|"$/g, "")).filter(Boolean);
  const exts = win ? [".exe", ".cmd"] : [""];
  for (const dir of dirs) for (const nombre of ["higgsfield", "higgs"]) for (const ext of exts) {
    const f = p.join(dir, nombre + ext); if (!env.existe(f)) continue;
    if (!win || ext === ".exe") return { exe: f, prefijo: [] };
    const nativo = p.join(dir, "node_modules", "@higgsfield", "cli", "vendor", "hf.exe"); if (env.existe(nativo)) return { exe: nativo, prefijo: [] };
    const shim = env.leer(f) ?? "", m = /"%dp0%[\\/]+(node_modules[\\/]+@higgsfield[\\/]+cli[\\/]+bin[\\/]+[\w.-]+\.js)"/i.exec(shim);
    if (m) { const script = p.join(dir, ...m[1].split(/[\\/]+/)), node = dirs.map(d => p.join(d, "node.exe")).find(x => env.existe(x)); if (env.existe(script) && node) return { exe: node, prefijo: [script] }; }
  }
  return undefined;
}

/** Nada de lo que sale de aquí lleva correo, token ni dirección con identificador de la cuenta. */
export function sinSecretos(t: unknown): string {
  return String(t ?? "").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<correo>").replace(/Bearer\s+\S+/gi, "Bearer <token>").replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "<token>")
    .replace(/https?:\/\/\S+/gi, "<url>").replace(/\s+/g, " ").trim();
}
/** Arma los argumentos de `generate …`: arreglo, nunca cadena. Los nombres de parámetro se validan (no se cuela una bandera) y los valores van tal cual, con comillas, `&` o saltos de línea. */
export interface ReferenciasHiggs { imagenInicio?: string; imagenFin?: string; referenciasImagen?: string[]; referenciasVideo?: string[]; referenciasAudio?: string[] }

export function armarArgs(base: string[], params: Params, imagenInicio?: string, extra: string[] = [], referencias?: ReferenciasHiggs): string[] {
  const a = [...base];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (!/^[a-z][a-z0-9_]*$/.test(k)) throw new HiggsCliError("parametros", `El parámetro «${sinSecretos(k).slice(0, 40)}» no es válido.`);
    a.push(`--${k}`, typeof v === "boolean" ? (v ? "true" : "false") : String(v));
  }
  if (imagenInicio !== undefined && imagenInicio !== "") a.push("--start-image", imagenInicio);
  if (referencias?.imagenFin) a.push("--end-image", referencias.imagenFin);
  for (const f of referencias?.referenciasImagen ?? []) a.push("--image-references", f);
  for (const f of referencias?.referenciasVideo ?? []) a.push("--video-references", f);
  for (const f of referencias?.referenciasAudio ?? []) a.push("--audio-references", f);
  return [...a, ...extra];
}

// ---------- topes de créditos (módulo puro: el motor solo guarda el contador)
export interface RegistroGasto { tipo: TipoGen; modelo: string; creditos: number; segundos: number; id: string; saldo?: number }
/** Contador de la corrida: UN objeto compartido por todas las ramas y subflujos (viaja por referencia en `ctx.higgs.cli`). */
export interface GastoCorrida { creditos: number; trabajos: number; omitidos: string[]; gastos: RegistroGasto[] }
export const gastoNuevo = (): GastoCorrida => ({ creditos: 0, trabajos: 0, omitidos: [], gastos: [] });
export interface DiaCreditos {
  /** `undefined` = reservado y guardado (síncrono); si no, el motivo. */ reservar(creditos: number): string | undefined;
  /** Corrige una reserva ya hecha (+ sube, − baja) sin contar otro trabajo; `undefined` = hecho. */ ajustar(delta: number): string | undefined;
  devolver(creditos: number): void; gastadoHoy?(): number;
}
export interface Control { gasto: GastoCorrida; topes: { porCorrida: number; porDia: number }; dia?: DiaCreditos }
const r2 = (n: number) => Math.round(n * 10000) / 10000;
const EPS = 1e-9;
const fmt = (n: number) => String(r2(n)).replace(".", ",");
/** Reserva SÍNCRONA: corrida y día, o ninguno. */
export function reservar(c: Control, creditos: number): string | undefined {
  const g = c.gasto, resto = r2(Math.max(0, c.topes.porCorrida - g.creditos));
  if (c.topes.porCorrida >= 0 && g.creditos + creditos > c.topes.porCorrida + EPS) return `costaba ${fmt(creditos)} créditos y quedaban ${fmt(resto)} del tope por corrida (${fmt(c.topes.porCorrida)}; ya se gastaron ${fmt(g.creditos)}). Súbelo en «pradera.higgsfield.creditosPorCorrida» si lo necesitas`;
  const dia = c.dia?.reservar(creditos); if (dia) return dia;
  g.creditos = r2(g.creditos + creditos); g.trabajos += 1; return undefined;
}
export function liberar(c: Control, creditos: number): void { c.gasto.creditos = Math.max(0, r2(c.gasto.creditos - creditos)); c.gasto.trabajos = Math.max(0, c.gasto.trabajos - 1); c.dia?.devolver(creditos); }
/** Ajusta una reserva al costo real, también síncrono. `undefined` = ajustada; si el real ya no cabe devuelve el motivo y deja la reserva como estaba (el llamador la libera). */
export function ajustar(c: Control, reservado: number, real: number): string | undefined {
  const delta = r2(real - reservado); if (Math.abs(delta) < EPS) return undefined;
  const g = c.gasto;
  if (delta < 0) { g.creditos = Math.max(0, r2(g.creditos + delta)); c.dia?.ajustar(delta); return undefined; }
  if (c.topes.porCorrida >= 0 && g.creditos + delta > c.topes.porCorrida + EPS) return `costaba ${fmt(real)} créditos y quedaban ${fmt(r2(Math.max(0, c.topes.porCorrida - g.creditos + reservado)))} del tope por corrida (${fmt(c.topes.porCorrida)}). Súbelo en «pradera.higgsfield.creditosPorCorrida» si lo necesitas`;
  const dia = c.dia?.ajustar(delta); if (dia) return dia;
  g.creditos = r2(g.creditos + delta); return undefined;
}

// ---------- adaptador
export interface DepsCli {
  anotarTrabajo?: (trabajo: RegistroGasto) => void;
  ejecutar: Ejecutor; entorno: EntornoBin;
  /** Descarga del resultado (https público, sin credenciales). */ fetch: HiggsFetch; escribir(ruta: string, bytes: Uint8Array): Promise<void>;
  /** Contador y topes; sin él no hay tope (solo pruebas). */ control?: Control;
  log?: (t: string) => void; ahora?: () => number; dormir?: (ms: number) => Promise<void>;
}
export interface Disponible { ok: boolean; motivo?: string; saldo?: number; plan?: string }
export interface OpcionesGen extends ReferenciasHiggs { /** Carpeta de la corrida donde se guarda el archivo. */ carpeta: string; /** Nombre sin extensión. */ nombre: string; esperaMs?: number; /** «el clip», «la imagen»…: va en el motivo de lo omitido. */ rotulo?: string }
export interface ResultadoGen { archivo: string; creditos: number; segundos: number; modelo: string; id: string }
export interface HiggsCli {
  disponible(): Promise<Disponible>; saldo(): Promise<number>;
  costo(tipo: TipoGen, modelo: string, params?: Params, o?: ReferenciasHiggs): Promise<number>;
  generar(tipo: TipoGen, modelo: string, params: Params, o: OpcionesGen): Promise<ResultadoGen>;
  recuperar?(id: string, archivo: string): Promise<void>;
}
const ARTICULO: Record<TipoGen, string> = { imagen: "la imagen", video: "el clip", voz: "la voz", musica: "la música" };
const EXT: Record<TipoGen, string> = { imagen: ".png", video: ".mp4", voz: ".mp3", musica: ".mp3" };
const num = (v: unknown): number | undefined => { const n = typeof v === "number" ? v : Number(v); return Number.isFinite(n) ? n : undefined; };
/** Primer JSON del texto (la herramienta a veces antepone líneas de estado). */
function json(t: string): unknown { const i = t.search(/[[{]/); if (i < 0) return undefined; try { return JSON.parse(t.slice(i)); } catch { return undefined; } }

export function crearHiggsCli(d: DepsCli): HiggsCli {
  const log = (t: string) => d.log?.(t), ahora = () => (d.ahora ?? Date.now)();
  const bin = () => { const b = resolverBinario(d.entorno); if (!b) throw new HiggsCliError("sin_binario", MSG_INSTALAR); return b; };
  const correr = async (args: string[], timeoutMs: number): Promise<ResProc> => { const b = bin(); return d.ejecutar(b.exe, [...b.prefijo, ...args], { timeoutMs }); };
  /** Clasifica el fallo de un proceso por su código de salida y su texto (sin secretos). `previo` = falló antes de crear el trabajo (nada se cobró). */
  const falla = (r: ResProc): { e: HiggsCliError; previo: boolean } => {
    const t = sinSecretos(`${r.error} ${r.salida}`).slice(0, 240);
    if (r.agotado) return { e: new HiggsCliError("tiempo", "Higgsfield no terminó a tiempo y se dejó de esperar (el trabajo puede seguir generándose y cobrarse: revisa `higgsfield generate list`)."), previo: false };
    if (/not (logged|signed) in|log ?in\b|unauthori[sz]ed|auth login|token (is )?expired/i.test(t)) return { e: new HiggsCliError("sin_sesion", MSG_INSTALAR), previo: true };
    if (/workspace/i.test(t)) return { e: new HiggsCliError("sin_espacio", MSG_ESPACIO), previo: true };
    if (/insufficient|not enough|out of credits|no credits|balance/i.test(t)) return { e: new HiggsCliError("saldo", `A Higgsfield no le quedan créditos para esto (${t}).`), previo: true };
    if (/nsfw|moderation|content policy|blocked|forbidden content|safety/i.test(t)) return { e: new HiggsCliError("contenido", `Higgsfield rechazó el contenido (${t}). Cambia el pedido; no se puede forzar.`), previo: false };
    if (r.codigo === 4) return { e: new HiggsCliError("parametros", `Higgsfield rechazó los parámetros (${t}).`), previo: true };
    return { e: new HiggsCliError("fallo", `Higgsfield falló (salida ${r.codigo ?? "?"}${t ? `: ${t}` : ""}).`), previo: false };
  };

  const disponible = async (): Promise<Disponible> => {
    try { bin(); } catch (e) { return { ok: false, motivo: (e as Error).message }; }
    let r: ResProc; try { r = await correr(["account", "status", "--json"], 30_000); } catch (e) { return { ok: false, motivo: `No pude ejecutar Higgsfield: ${sinSecretos((e as Error).message).slice(0, 160)}` }; }
    if (r.codigo !== 0) return { ok: false, motivo: MSG_INSTALAR };
    const j = json(r.salida) as { credits?: unknown; subscription_plan_type?: unknown } | undefined, saldo = num(j?.credits);
    if (saldo === undefined) return { ok: false, motivo: MSG_INSTALAR };
    let ws: ResProc; try { ws = await correr(["workspace", "status", "--json"], 30_000); } catch { return { ok: false, motivo: MSG_ESPACIO }; }
    const w = json(ws.salida) as { is_selected?: unknown } | undefined;
    if (ws.codigo !== 0 || !w || w.is_selected === false) return { ok: false, motivo: MSG_ESPACIO };
    return { ok: true, saldo, ...(typeof j?.subscription_plan_type === "string" ? { plan: j.subscription_plan_type } : {}) };
  };
  const saldo = async (): Promise<number> => {
    const r = await correr(["account", "status", "--json"], 30_000); if (r.codigo !== 0) throw falla(r).e;
    const s = num((json(r.salida) as { credits?: unknown } | undefined)?.credits); if (s === undefined) throw new HiggsCliError("fallo", "Higgsfield no informó el saldo."); return s;
  };
  const costo = async (_tipo: TipoGen, modelo: string, params: Params = {}, o: ReferenciasHiggs = {}): Promise<number> => {
    if (!/^[a-z0-9][a-z0-9_.-]*$/i.test(modelo)) throw new HiggsCliError("parametros", `El modelo «${sinSecretos(modelo).slice(0, 40)}» no es válido.`);
    const r = await correr(armarArgs(["generate", "cost", modelo], params, o.imagenInicio, ["--json"], o), 60_000); if (r.codigo !== 0) throw falla(r).e;
    const c = num((json(r.salida) as { credits?: unknown } | undefined)?.credits); if (c === undefined || c < 0) throw new HiggsCliError("fallo", "Higgsfield no informó el costo."); return c;
  };
  const generar = async (tipo: TipoGen, modelo: string, params: Params, o: OpcionesGen): Promise<ResultadoGen> => {
    const rotulo = o.rotulo ?? ARTICULO[tipo], c = d.control;
    if (!/^[a-z0-9][a-z0-9_.-]*$/i.test(modelo)) throw new HiggsCliError("parametros", `El modelo «${sinSecretos(modelo).slice(0, 40)}» no es válido.`);
    const args = armarArgs(["generate", "create", modelo], params, o.imagenInicio, ["--wait", "--wait-timeout", `${Math.max(1, Math.ceil((o.esperaMs ?? CLI_ESPERA_MS) / 60_000))}m`, "--json"], o);
    // 1) RESERVA SÍNCRONA con el precio previo, antes de la primera espera: N ramas a la vez no pueden pasarse del tope. Si el precio previo (conservador) no cabe, se mira el costo
    //    real (gratis) y se reserva ESE de forma atómica (comprobar + sumar sin espera en medio): un modelo desconocido no se omite por una estimación alta.
    let reservado = precioPrevio(tipo, modelo, params), real: number | undefined;
    const omitir = (m: string): never => { const texto = `se omitió ${rotulo}: ${m}`; c?.gasto.omitidos.push(texto); throw new HiggsCliError("tope", texto); };
    if (c) {
      const motivo = reservar(c, reservado);
      if (motivo) {
        try { real = await costo(tipo, modelo, params, o); } catch { omitir(motivo); }
        const m2 = reservar(c, real!); if (m2) omitir(m2);
        reservado = real!;
      }
    }
    let cobrable = false, creando = false;
    try {
      // 2) costo real (gratis, no crea trabajo) y ajuste de la reserva
      if (real === undefined) {
        real = await costo(tipo, modelo, params, o);
        if (c) { const m = ajustar(c, reservado, real); if (m) omitir(m); }
        reservado = real;
      }
      // 3) crear y esperar (aquí sí se cobra)
      creando = true; const t0 = ahora(), r = await correr(args, (o.esperaMs ?? CLI_ESPERA_MS) + 60_000);
      const trabajos = json(r.salida), lista = (Array.isArray(trabajos) ? trabajos : trabajos ? [trabajos] : []) as Array<{ id?: unknown; status?: unknown; result_url?: unknown }>, tr = lista[0], id = typeof tr?.id === "string" ? tr.id : "";
      if (id) cobrable = true;
      if (r.codigo !== 0 && !tr?.result_url) { const f = falla(r); if (f.previo && !cobrable && c) { liberar(c, reservado); reservado = 0; } throw f.e instanceof HiggsCliError && id ? new HiggsCliError(f.e.codigo, f.e.message, id) : f.e; }
      const st = String(tr?.status ?? "");
      if (st && st !== "completed") { const f = /nsfw|moderat/i.test(st) ? "contenido" : "fallo"; throw new HiggsCliError(f, f === "contenido" ? "Higgsfield rechazó el contenido: cambia el pedido; no se puede forzar." : `Higgsfield dejó el trabajo en estado «${sinSecretos(st).slice(0, 30)}».`, id || undefined); }
      if (typeof tr?.result_url !== "string" || !tr.result_url) throw new HiggsCliError("fallo", "Higgsfield terminó pero no entregó el resultado.", id || undefined);
      const segundos = Math.round((ahora() - t0) / 1000);
      d.anotarTrabajo?.({ tipo, modelo, creditos: real, segundos, id });
      // 4) descarga (lo único que se reintenta: la generación ya está pagada)
      let bytes: Uint8Array;
      try { bytes = await descargarClip({ llave: {}, fetch: d.fetch, ...(d.dormir ? { dormir: d.dormir } : {}) }, tr.result_url); }
      catch (e) { throw new HiggsCliError("descarga", `No pude bajar ${rotulo} generado (ya está cobrado; sigue en tu cuenta de Higgsfield, id ${id}): ${sinSecretos((e as Error).message).slice(0, 140)}`, id); }
      const archivo = nodePath.join(o.carpeta, o.nombre + EXT[tipo]); await d.escribir(archivo, bytes);
      let sd: number | undefined; try { sd = await saldo(); } catch { /* el saldo es informativo */ }
      const gasto: RegistroGasto = { tipo, modelo, creditos: real, segundos, id, ...(sd !== undefined ? { saldo: sd } : {}) };
      c?.gasto.gastos.push(gasto);
      log(`${tipo} ${modelo} ${r2(real)} créditos · ${segundos} s${sd !== undefined ? ` · saldo ${r2(sd)}` : ""}`);
      return { archivo, creditos: real, segundos, modelo, id };
    } catch (e) {
      // la reserva se devuelve solo si SEGURO no se cobró: falló antes de crear el trabajo (el costo es gratis y no crea nada). Una vez pedida la creación, solo se devuelve
      // si la herramienta dijo que falló antes de crear (parámetros, sesión, saldo: ya liberada arriba); lo ambiguo (tiempo, red, descarga) se conserva.
      if (c && reservado > 0 && !creando) liberar(c, reservado);
      throw e;
    }
  };
  const recuperar = async (id: string, archivo: string): Promise<void> => {
    if (!/^[a-z0-9-]{8,80}$/i.test(id)) throw new HiggsCliError("parametros", "El id de Higgsfield no es válido.");
    const r = await correr(["generate", "get", id, "--json"], 30_000);
    if (r.codigo !== 0) throw falla(r).e;
    const respuesta = json(r.salida);
    const trabajo = (Array.isArray(respuesta) ? respuesta[0] : respuesta) as { status?: string; result_url?: string } | undefined;
    if (trabajo?.status !== "completed" || !trabajo.result_url) throw new HiggsCliError("fallo", "Higgsfield todavía no entregó la salida del trabajo guardado.", id);
    await d.escribir(archivo, await descargarClip({ llave: {}, fetch: d.fetch }, trabajo.result_url));
  };
  return { disponible, saldo, costo, generar, recuperar };
}
