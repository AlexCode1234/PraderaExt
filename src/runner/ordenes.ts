import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";

/**
 * ÓRDENES EXTERNAS DE CORRIDA (2026-11-28, pedido del autor: «cada bot que genera video o imagen corre, queda en Publicar y yo reviso»).
 * Quien no puede pulsar la interfaz (el equipo) deja `<globalStorage>/ordenes/<id>.json` con `{bot, flujo?, motivo?}` y la extensión la corre como
 * «Ejecutar bot ahora» (manual): mismo camino (`FlowRunner.run`), mismas guardas y mismo modo de publicación. Nada sale a redes que no saldría con el botón.
 *  - Una sola ventana la toma: reclamo atómico de la cola de cupos (`orden|<id>|<fecha del archivo>`). Al tomarla se mueve a `ordenes/tomadas/`.
 *  - Al terminar escribe `ordenes/resultados/<id>.json` (escritura atómica). Una orden inválida deja su resultado con el motivo; nunca lanza.
 *  - Solo acepta ids de bots existentes y flujos de su plantilla; cualquier otra clave se ignora.
 *  - Un archivo que se está escribiendo (modificado hace menos de `ESPERA_MS`) se deja para la próxima vuelta.
 *  - Si el bot está corriendo en ESTA ventana, la orden espera (no se toma) y se reintenta en la próxima vuelta; con tope (r6): si la orden lleva
 *    `ESPERA_OCUPADO_MS` esperando, se toma y responde «no-corrio» con ese motivo exacto (una corrida colgada no deja la orden esperando para siempre).
 *  - r6: una corrida que termina bien SIN dejar pieza en Publicar responde «sin-pieza» con el último aviso de la corrida (nunca «ok» en silencio).
 */
export const ESPERA_MS = 1500;
/** Tope de espera de una orden cuyo bot sigue ocupado en esta ventana (una producción completa dura ~20 min; 45 deja margen). */
export const ESPERA_OCUPADO_MS = 45 * 60_000;
export const ID_ORDEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
export type EstadoOrden = "ok" | "parcial" | "sin-pieza" | "ajustes" | "pendiente-revision" | "fallo" | "no-corrio" | "invalida";
export interface Orden { bot: string; flujo?: string; motivo?: string }
export interface ResultadoOrden {
  orden: string; bot: string; flujo?: string; motivo?: string; runId?: string; estado: EstadoOrden; inicio: string; fin: string;
  error?: string; pieza?: string; carpeta?: string;
}
/** Lo que deja una corrida (lo arma el motor desde el registro de la ejecución). */
export interface CorridaOrden { runId?: string; corrio: boolean; ok?: boolean; error?: string; ajusteEditorial?: string; publicacionPendiente?: string; pieza?: string; carpeta?: string; motivoNoCorrio?: string;
  /** Terminó bien pero no dejó pieza en Publicar: por qué (el último aviso de la corrida). */ sinPieza?: string }
export interface DepsOrdenes {
  dir: string;
  reclamar(clave: string): Promise<boolean>;
  /** undefined = el bot no existe; si existe, los ids de flujo de su plantilla (vacío = sin plantilla). */
  flujosDe(botId: string): string[] | undefined;
  /** por qué el bot está ocupado (en esta ventana o en otra, por la marca entre ventanas); undefined = libre. */
  ocupado(botId: string): string | undefined | Promise<string | undefined>;
  correr(botId: string, flujo: string | undefined, runId: string): Promise<CorridaOrden>;
  /** 0.37.1: órdenes `{"tipo":"alta"}` (src/runner/ordenAlta.ts): da de alta praderas y bots que falten. Sin esto, una orden de alta responde «invalida». */
  alta?(orden: unknown): Promise<Record<string, unknown> & { estado: "ok" | "parcial" | "invalida" }>;
  log?(l: string): void;
  ahora?(): Date;
}

/** Valida el contenido de una orden. Pura: devuelve la orden limpia (solo `bot`, `flujo`, `motivo`) o el motivo del rechazo. */
export function leerOrden(crudo: string, flujosDe: DepsOrdenes["flujosDe"]): { orden?: Orden; motivo?: string } {
  let j: unknown;
  try { j = JSON.parse(crudo.replace(/^﻿/, "")); } catch { return { motivo: "La orden no es JSON válido." }; }
  if (!j || typeof j !== "object" || Array.isArray(j)) return { motivo: "La orden debe ser un objeto JSON {bot, flujo?, motivo?}." };
  const o = j as Record<string, unknown>;
  if (typeof o.bot !== "string" || !o.bot.trim()) return { motivo: "Falta «bot» (el id del bot)." };
  const bot = o.bot.trim(), flujos = flujosDe(bot);
  if (!flujos) return { motivo: `No existe un bot con id «${bot.slice(0, 60)}».` };
  if (!flujos.length) return { motivo: "El bot no tiene plantilla asignada." };
  if (o.flujo !== undefined && (typeof o.flujo !== "string" || !o.flujo.trim())) return { motivo: "«flujo» debe ser el id de un flujo de la plantilla." };
  const flujo = typeof o.flujo === "string" ? o.flujo.trim() : undefined;
  if (flujo && !flujos.includes(flujo)) return { motivo: `La plantilla del bot no tiene el flujo «${flujo.slice(0, 60)}» (tiene: ${flujos.join(", ")}).` };
  const motivo = typeof o.motivo === "string" && o.motivo.trim() ? o.motivo.trim().slice(0, 300) : undefined;
  return { orden: { bot, ...(flujo ? { flujo } : {}), ...(motivo ? { motivo } : {}) } };
}
export function estadoDeCorrida(c: CorridaOrden): EstadoOrden {
  if (!c.corrio) return "no-corrio";
  if (c.ok) return c.sinPieza && !c.pieza ? "sin-pieza" : "ok";
  if (c.publicacionPendiente) return "pendiente-revision";
  if (c.ajusteEditorial) return "ajustes";
  return "fallo";
}

/** Por qué una corrida que terminó bien no dejó pieza: la última tarjeta que corrió (si es un aviso, su texto). Pura. */
export function motivoSinPieza(rec: { steps?: ReadonlyArray<{ title: string; kind: string; status: string; output?: string; skipped?: boolean }> }): string {
  const ultima = [...(rec.steps ?? [])].reverse().find(s => s.status === "ok" && !s.skipped);
  if (!ultima) return "La corrida terminó sin pasar por ninguna tarjeta y no dejó pieza en Publicar.";
  const texto = ultima.kind === "notify" && ultima.output?.trim() ? `: ${ultima.output.trim().slice(0, 400)}` : "";
  return `Terminó en «${ultima.title}» sin dejar pieza en Publicar${texto}`;
}

/** El `tipo` de una orden (undefined si no trae o el JSON no se puede leer: ahí lo decide `leerOrden`). */
export function tipoDeOrden(crudo: string): string | undefined {
  try { const j = JSON.parse(crudo.replace(/^﻿/, "")) as { tipo?: unknown }; return j && typeof j === "object" && !Array.isArray(j) && j.tipo !== undefined ? String(j.tipo) : undefined; } catch { return undefined; }
}

async function escribirAtomico(file: string, texto: string) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  await fs.writeFile(tmp, texto); await fs.rename(tmp, file);
}

export class OrdenesExternas {
  private vuelta?: Promise<number>;
  private enCurso = new Set<string>();
  constructor(private d: DepsOrdenes) {}
  private ahora() { return this.d.ahora?.() ?? new Date(); }
  get carpeta() { return this.d.dir; }
  /** Revisa la carpeta: toma y lanza las órdenes listas. Una vuelta a la vez; devuelve cuántas tomó. Nunca lanza. */
  sondear(): Promise<number> {
    if (this.vuelta) return this.vuelta;
    this.vuelta = this.revisar().catch(e => { this.d.log?.(`[ordenes] no pude revisar la carpeta: ${(e as Error).message}`); return 0; }).finally(() => { this.vuelta = undefined; });
    return this.vuelta;
  }
  /** Espera a que terminen las corridas que esta ventana tomó (para pruebas y para el cierre ordenado). */
  async esperar(): Promise<void> { while (this.enCurso.size) await new Promise(r => setTimeout(r, 20)); }
  private async revisar(): Promise<number> {
    await fs.mkdir(path.join(this.d.dir, "tomadas"), { recursive: true });
    await fs.mkdir(path.join(this.d.dir, "resultados"), { recursive: true });
    let n = 0;
    for (const f of (await fs.readdir(this.d.dir)).sort()) {
      if (!f.toLowerCase().endsWith(".json")) continue;
      const id = f.slice(0, -5), file = path.join(this.d.dir, f);
      const st = await fs.stat(file).catch(() => undefined);
      if (!st?.isFile() || +this.ahora() - st.mtimeMs < ESPERA_MS) continue;          // se está escribiendo: la próxima vuelta
      const crudo = await fs.readFile(file, "utf8").catch(() => undefined); if (crudo === undefined) continue;
      if (!ID_ORDEN.test(id)) { await this.tomarYResponder(id.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || "orden", file, st.mtime, { motivo: "Nombre de orden inválido: usa letras, números, punto, guion o guion bajo (máximo 80)." }); n++; continue; }
      const tipo = tipoDeOrden(crudo);
      if (tipo !== undefined && tipo !== "corrida") {                                       // 0.37.1: órdenes de otro tipo («alta»); sin tipo o «corrida» siguen siendo corridas
        if (await this.tomarOtroTipo(id, file, st.mtime, crudo, tipo)) n++;
        continue;
      }
      const leida = leerOrden(crudo, this.d.flujosDe);
      const ocupado = leida.orden ? await this.d.ocupado(leida.orden.bot) : undefined;
      if (leida.orden && ocupado) {                                                        // el bot está corriendo (aquí o en otra ventana): espera su turno, con tope
        const min = Math.round((+this.ahora() - st.mtimeMs) / 60_000);
        if (+this.ahora() - st.mtimeMs < ESPERA_OCUPADO_MS) continue;
        if (await this.tomarYResponder(id, file, st.mtime, { noCorrio: `El bot siguió ocupado ${ocupado} durante ${min} min (otra corrida suya no terminaba): la orden no corrió. Revisa la corrida en curso en la salida «Pradera» y vuelve a escribir la orden.`, bot: leida.orden.bot })) n++;
        continue;
      }
      if (await this.tomarYResponder(id, file, st.mtime, leida)) n++;
    }
    return n;
  }
  /** Orden que no es de corrida: «alta» corre `deps.alta`; cualquier otro tipo responde «invalida». Reclamo y movimiento a «tomadas» como las corridas. */
  private async tomarOtroTipo(id: string, file: string, mtime: Date, crudo: string, tipo: string): Promise<boolean> {
    if (!await this.d.reclamar(`orden|${id}|${mtime.toISOString()}`)) return false;
    const inicio = this.ahora().toISOString();
    let destino = path.join(this.d.dir, "tomadas", `${id}.json`);
    if (await fs.stat(destino).then(() => true, () => false)) destino = path.join(this.d.dir, "tomadas", `${id}.${inicio.replace(/[:.]/g, "-")}.json`);
    await fs.rename(file, destino).catch(() => undefined);
    let cuerpo: Record<string, unknown>;
    if (tipo !== "alta") cuerpo = { estado: "invalida", error: `Tipo de orden desconocido «${tipo.slice(0, 40)}» (usa «alta», «corrida» o ninguno).` };
    else if (!this.d.alta) cuerpo = { estado: "invalida", error: "Esta ventana no atiende órdenes de alta." };
    else { try { cuerpo = await this.d.alta(JSON.parse(crudo.replace(/^﻿/, ""))); } catch (e) { cuerpo = { estado: "invalida", error: (e as Error)?.message ?? String(e) }; } }
    this.d.log?.(`[ordenes] ${id}: ${tipo} → ${String(cuerpo.estado)}${cuerpo.error ? `: ${String(cuerpo.error)}` : ""}`);
    await escribirAtomico(path.join(this.d.dir, "resultados", `${id}.json`), JSON.stringify({ orden: id, tipo, ...cuerpo, inicio, fin: this.ahora().toISOString() }, null, 1))
      .catch(e => this.d.log?.(`[ordenes] ${id}: no pude escribir el resultado: ${(e as Error).message}`));
    return true;
  }
  /** Reclama la orden; si gana, la mueve a «tomadas» y corre (o responde el rechazo). false = la tomó otra ventana. */
  private async tomarYResponder(id: string, file: string, mtime: Date, leida: { orden?: Orden; motivo?: string } | { noCorrio: string; bot: string }): Promise<boolean> {
    if (!await this.d.reclamar(`orden|${id}|${mtime.toISOString()}`)) return false;
    const inicio = this.ahora().toISOString();
    let destino = path.join(this.d.dir, "tomadas", `${id}.json`);
    if (await fs.stat(destino).then(() => true, () => false)) destino = path.join(this.d.dir, "tomadas", `${id}.${inicio.replace(/[:.]/g, "-")}.json`);
    await fs.rename(file, destino).catch(() => undefined);
    const resultado = (r: Omit<ResultadoOrden, "orden" | "inicio" | "fin">) => escribirAtomico(path.join(this.d.dir, "resultados", `${id}.json`), JSON.stringify({ orden: id, ...r, inicio, fin: this.ahora().toISOString() } satisfies ResultadoOrden, null, 1))
      .catch(e => this.d.log?.(`[ordenes] ${id}: no pude escribir el resultado: ${(e as Error).message}`));
    if ("noCorrio" in leida) { this.d.log?.(`[ordenes] ${id}: no corrió: ${leida.noCorrio}`); await resultado({ bot: leida.bot, estado: "no-corrio", error: leida.noCorrio }); return true; }
    if (!leida.orden) { this.d.log?.(`[ordenes] ${id}: inválida: ${leida.motivo}`); await resultado({ bot: "", estado: "invalida", error: leida.motivo }); return true; }
    const o = leida.orden, runId = `orden${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    this.d.log?.(`[ordenes] ${id}: corre ${o.bot}${o.flujo ? ` · ${o.flujo}` : ""}${o.motivo ? ` (${o.motivo})` : ""}`);
    this.enCurso.add(id);
    void this.d.correr(o.bot, o.flujo, runId)
      .then(c => resultado({ bot: o.bot, ...(o.flujo ? { flujo: o.flujo } : {}), ...(o.motivo ? { motivo: o.motivo } : {}), ...(c.corrio ? { runId: c.runId ?? runId } : {}), estado: estadoDeCorrida(c),
        ...(c.error ?? c.motivoNoCorrio ?? c.ajusteEditorial ?? c.sinPieza ? { error: c.error ?? c.motivoNoCorrio ?? c.ajusteEditorial ?? c.sinPieza } : {}), ...(c.pieza ? { pieza: c.pieza } : {}), ...(c.carpeta ? { carpeta: c.carpeta } : {}) }))
      .catch(e => resultado({ bot: o.bot, ...(o.flujo ? { flujo: o.flujo } : {}), estado: "fallo", error: (e as Error)?.message ?? String(e) }))
      .finally(() => this.enCurso.delete(id));
    return true;
  }
}
