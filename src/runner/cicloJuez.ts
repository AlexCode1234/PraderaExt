import * as fs from "node:fs/promises";
import * as path from "node:path";
import { ListaCompartida, archivoLista, type ArchivoLista } from "./listaCompartida";
import { MAX_CORRECCIONES_JUEZ, motivoCorreccionesAgotadas, redactarFalla, type Falla } from "./veredicto";

/**
 * CICLO DE CORRECCIÓN DEL JUEZ POR PIEZA (2026-11-28, regla del autor): mientras el juez deje observaciones, la pieza se corrige sola hasta
 * MAX_CORRECCIONES_JUEZ veces; agotadas, queda «necesita tu revisión» con lo que el juez sigue observando. Un solo contador por pieza
 * (bot + corrida) suma las vueltas AUTOMÁTICAS (dentro de la producción) y las MANUALES («Devolver al juez», «Enviar ajustes del juez»).
 *
 * No confundir con `presupuestoLlamadasDeCorrecciones` (episodio.ts): ese tope cuenta LLAMADAS a modelos de los directores, no vueltas.
 *
 * Persistencia: un archivo (`ciclos-juez.json`, escritura atómica) junto a la bandeja de publicaciones; nada vive solo en memoria. Al recargar
 * (reinicio del IDE) una vuelta que estaba corriendo o en cola queda «interrumpida»: sigue contada y se puede pedir otra vez con el MISMO número
 * sin descontar de nuevo (no se duplica ni se pierde el contador). Módulo sin vscode: lo prueban los unitarios.
 */
export type OrigenCorreccion = "auto" | "persona" | "juez";
export type EstadoVuelta = "en-cola" | "corriendo" | "hecha" | "interrumpida";
export interface VueltaCorreccion { n: number; origen: OrigenCorreccion; at: string; estado: EstadoVuelta; texto?: string }
/** corrigiendo = quedan vueltas · limpia = el juez no dejó observaciones · necesita-revision = se agotaron con observaciones · aceptada/rechazada = decidió la persona. */
export type EstadoCiclo = "corrigiendo" | "limpia" | "necesita-revision" | "aceptada" | "rechazada";
export interface CicloPieza {
  pieza: string; botId: string; runId: string;
  /** Vueltas de corrección gastadas (automáticas + manuales). */ usadas: number; max: number;
  vueltas: VueltaCorreccion[]; estado: EstadoCiclo;
  /** Lo que el juez sigue observando (localizado por escena y campo). */ fallas: Falla[];
  /** Gasto informado de las relanzadas manuales (USD); ausente = el proveedor no informó costo. */ gastoUsd?: number;
  /** Carpeta de la corrida (biblia, animatic, montaje previo) y último punto de control desde el que se retoma la pieza. */ carpeta?: string; puntoId?: string;
  at: string;
  /** Último cambio (r5, fusión entre ventanas de VS Code). */ mod?: string;
}
export const clavePieza = (botId: string, runId: string): string => `${botId}|${runId}`;
const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** `perdido` = el contador no se pudo leer (corrupto: se guardó aparte en `copia`; ilegible: error de disco). `ausente` = el archivo no existe (instalación nueva… o se borró). */
export interface LecturaCiclos { items: CicloPieza[]; perdido?: "corrupto" | "ilegible"; copia?: string; ausente?: boolean }
export interface ArchivoCiclos { leer(): Promise<LecturaCiclos>; guardar(c: CicloPieza[]): Promise<void>;
  /** el contador compartido entre ventanas (relee y fusiona antes de escribir, lápidas, candado). Sin ella (dobles de prueba) se guarda como antes. */ lista?: ArchivoLista<CicloPieza> }
const esCiclo = (x: unknown): x is CicloPieza => !!x && typeof x === "object" && typeof (x as CicloPieza).pieza === "string" && typeof (x as CicloPieza).botId === "string" && typeof (x as CicloPieza).runId === "string" && Array.isArray((x as CicloPieza).vueltas) && Number.isFinite((x as CicloPieza).usadas) && Number.isFinite((x as CicloPieza).max) && Array.isArray((x as CicloPieza).fallas);
export function archivoCiclos(dir: string, ahora: () => Date = () => new Date()): ArchivoCiclos {
  const file = path.join(dir, "ciclos-juez.json");
  return {
    lista: archivoLista<CicloPieza>(file, (x): x is CicloPieza[] => Array.isArray(x) && x.every(esCiclo)),
    async leer() {
      let crudo: string;
      try { crudo = await fs.readFile(file, "utf8"); } catch (e) { return (e as NodeJS.ErrnoException).code === "ENOENT" ? { items: [], ausente: true } : { items: [], perdido: "ilegible" }; }
      let items: unknown;
      try { items = JSON.parse(crudo); } catch { items = undefined; }
      if (Array.isArray(items) && items.every(esCiclo)) return { items };
      // corrupto: NO se pisa. Se aparta con la fecha para poder recuperarlo a mano y el contador parte de cero «perdido» (la pieza no recibe vueltas de regalo)
      const copia = path.join(dir, `ciclos-juez.corrupto-${ahora().toISOString().replace(/[:.]/g, "-")}.json`);
      try { await fs.rename(file, copia); } catch { return { items: [], perdido: "corrupto" }; }
      return { items: [], perdido: "corrupto", copia };
    },
    // temporal + rename: cerrar VS Code en medio de la escritura deja el archivo anterior intacto, nunca uno a medias
    async guardar(c) {
      await fs.mkdir(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      try { await fs.writeFile(tmp, JSON.stringify(c)); await fs.rename(tmp, file); }
      catch (e) { await fs.rm(tmp, { force: true }).catch(() => undefined); throw e; }
    },
  };
}

/** Lo que la ficha necesita para pintar «Corrección 2 de 4» y decidir qué botones quedan activos. */
export interface ResumenCiclo {
  usadas: number; max: number; estado: EstadoCiclo;
  /** Número de la próxima vuelta que puede pedir la persona (idempotencia: el clic manda este número). Sin él, no hay devolución posible. */ siguiente?: number;
  /** Por qué los botones de devolución están deshabilitados. */ bloqueo?: string;
  enCola: boolean; corriendo: boolean; gastoUsd?: number; fallas: string[];
  /** Qué pasó en cada vuelta (n, quién la pidió: auto/persona/juez, cómo terminó): la ficha lo cuenta en el dictamen. */ vueltas: Array<{ n: number; origen: string; estado: string }>;
}
export function resumenCiclo(c: CicloPieza | undefined, max = MAX_CORRECCIONES_JUEZ): ResumenCiclo {
  if (!c) return { usadas: 0, max, estado: "corrigiendo", siguiente: 1, enCola: false, corriendo: false, fallas: [], vueltas: [] };
  const interrumpida = c.vueltas.find(v => v.estado === "interrumpida");
  const enCola = c.vueltas.some(v => v.estado === "en-cola"), corriendo = c.vueltas.some(v => v.estado === "corriendo");
  const cerrada = c.estado === "aceptada" || c.estado === "rechazada";
  const bloqueo = cerrada ? "La pieza ya se decidió." : enCola ? "Hay una corrección en cola." : corriendo ? "Hay una corrección en curso." : undefined;
  return { usadas: c.usadas, max: c.max, estado: c.estado, ...(bloqueo ? { bloqueo } : { siguiente: interrumpida?.n ?? c.usadas + 1 }), enCola, corriendo, ...(c.gastoUsd !== undefined ? { gastoUsd: c.gastoUsd } : {}), fallas: c.fallas.map(redactarFalla), vueltas: c.vueltas.map(v => ({ n: v.n, origen: v.origen, estado: v.estado })) };
}

export type RespuestaPedido = { ok: true; n: number; reintento: boolean } | { ok: false; motivo: string; duplicada?: boolean; agotadas?: boolean };

export class CiclosJuez {
  private items: CicloPieza[] = [];
  private serial: Promise<unknown> = Promise.resolve();
  private max: number; private ahora: () => Date;
  constructor(private io: ArchivoCiclos, o: { max?: number; ahora?: () => Date; /** Avisa al panel que cambió un contador (repinta la ficha). */ cambio?: () => void;
    /** Piezas que ya tienen veredictos del juez (p. ej. las de la bandeja de Publicaciones). Si el contador se pierde, esas piezas NO reciben vueltas de regalo: quedan «necesita tu revisión». */ piezasConHistorial?: () => Promise<ReadonlyArray<{ botId: string; runId: string; /** La pieza espera ajustes del juez: la única que queda agotada si se pierde el contador. */ enAjustes?: boolean }>>;
    /** Aviso único al persona cuando el contador se perdió. */ aviso?: (texto: string) => void } = {}) { this.max = o.max ?? MAX_CORRECCIONES_JUEZ; this.ahora = o.ahora ?? (() => new Date()); this.cambio = o.cambio ?? (() => undefined); this.historial = o.piezasConHistorial; this.avisar = o.aviso ?? (() => undefined); }
  private cambio: () => void; private historial?: () => Promise<ReadonlyArray<{ botId: string; runId: string; enAjustes?: boolean }>>; private avisar: (texto: string) => void;
  private sync = new ListaCompartida<CicloPieza>(c => c.pieza, () => this.ahora());
  private cargado = false;
  // cada operación parte de lo que hay en disco (otra ventana pudo contar una vuelta o archivar) y cada escritura fusiona antes de guardar
  private exclusivo<T>(f: () => Promise<T>): Promise<T> { const job = this.serial.then(async () => { if (this.cargado) await this.refrescar(); return f(); }); this.serial = job.catch(() => undefined); return job; }
  private async refrescar() {
    const d = await this.io.lista?.leerEstado().catch(() => undefined); if (!d) return;
    this.sync.sellar(this.items); const r = this.sync.fusionar(this.items, d);
    const antes = JSON.stringify(this.items); this.items = r.items; this.sync.confirmar(r.items, r.lapidas, d.mtime);
    if (JSON.stringify(this.items) !== antes) this.cambio();
  }
  private async guardar() {
    if (!this.io.lista) { await this.io.guardar(this.items); this.cambio(); return; }
    this.sync.sellar(this.items);
    const r = await this.io.lista.transaccion(d => this.sync.fusionar(this.items, d));
    this.items = r.items; this.sync.confirmar(r.items, r.lapidas, r.mtime); this.cambio();
  }
  /** relee el disco (otras ventanas). El motor la llama cada pocos segundos. */
  sincronizar(): Promise<void> { return this.exclusivo(async () => undefined); }
  /** «Archivar y partir de cero»: entrega a `respaldar` los contadores (fusionados con el disco), deja lápida de cada uno y queda vacío. */
  archivarTodo(respaldar: (items: CicloPieza[]) => Promise<void>): Promise<CicloPieza[]> {
    return this.exclusivo(async () => {
      if (!this.io.lista) throw new Error("El contador del juez no está en disco.");
      let archivados: CicloPieza[] = [];
      this.sync.sellar(this.items);
      const r = await this.io.lista.transaccion(async d => {
        const f = this.sync.fusionar(this.items, d); archivados = f.items;
        await respaldar(clonar(archivados));
        const fecha = this.ahora().toISOString(), lapidas = { ...f.lapidas }; for (const c of [...f.items, ...d.items]) lapidas[c.pieza] = fecha;
        return { items: [], lapidas };
      });
      this.items = []; this.sync.confirmar([], r.lapidas, r.mtime); this.cambio();
      return clonar(archivados);
    });
  }
  /** Pieza con veredictos previos cuyo contador se perdió: se trata como agotada (necesita tu revisión), nunca como nueva. */
  private crearAgotada(botId: string, runId: string): CicloPieza {
    return { pieza: clavePieza(botId, runId), botId, runId, usadas: this.max, max: this.max, vueltas: [], estado: "necesita-revision", fallas: [], at: this.ahora().toISOString() };
  }
  private crear(botId: string, runId: string): CicloPieza {
    const pieza = clavePieza(botId, runId);
    let c = this.items.find(x => x.pieza === pieza);
    if (!c) { c = { pieza, botId, runId, usadas: 0, max: this.max, vueltas: [], estado: "corrigiendo", fallas: [], at: this.ahora().toISOString() }; this.items.push(c); }
    return c;
  }
  /** Lee lo persistido. Lo que estaba corriendo o en cola cuando se cerró el IDE queda interrumpido (contado, reintentable con su número). */
  async cargar(): Promise<void> {
    return this.exclusivo(async () => {
      const l = await this.io.leer();
      // lo archivado (lápidas) no vuelve; la fecha del archivo es la base para fusionar con otras ventanas
      const d = l.perdido ? undefined : await this.io.lista?.leerEstado().catch(() => undefined);
      this.items = d ? this.sync.adoptar({ ...d, items: l.items }) : l.items;
      this.cargado = true;
      let cambio = false;
      for (const c of this.items) for (const v of c.vueltas) if (v.estado === "corriendo" || v.estado === "en-cola") { v.estado = "interrumpida"; cambio = true; }
      // FALLA SEGURO: un contador que se perdió (corrupto, ilegible o borrado con piezas ya juzgadas) no regala 4 vueltas más. «Nunca existió» (instalación nueva, sin piezas con historial) sigue siendo 0.
      // Solo las piezas que esperan ajustes del juez quedan agotadas: una publicada o una que el juez nunca vio no tiene nada que revisar
      // (actualizar desde una versión sin este archivo dejaba TODA la bandeja en «Corrección 4 de 4»).
      const bandeja = this.historial ? await this.historial().catch(() => []) : [];
      const enAjustes = new Set(bandeja.filter(x => x.enAjustes).map(x => clavePieza(x.botId, x.runId)));
      // Reparación: agotadas sintéticas (sin vueltas ni carpeta) que una versión anterior creó para piezas que no esperan ajustes vuelven a no tener contador.
      if (this.historial) { const antes = this.items.length; this.items = this.items.filter(c => !(c.estado === "necesita-revision" && !c.vueltas.length && !c.carpeta && c.usadas >= c.max && !enAjustes.has(c.pieza))); if (this.items.length !== antes) cambio = true; }
      const previas = l.perdido || l.ausente ? bandeja.filter(x => x.enAjustes) : [];
      const sinRegistro = [...new Map(previas.filter(x => x.botId && x.runId && !this.items.some(c => c.pieza === clavePieza(x.botId, x.runId))).map(x => [clavePieza(x.botId, x.runId), x] as const)).values()];
      if (l.perdido || sinRegistro.length) {
        for (const x of sinRegistro) this.items.push(this.crearAgotada(x.botId, x.runId));
        if (sinRegistro.length) cambio = true;
        const piezas = sinRegistro.length ? `${sinRegistro.length} pieza(s) que esperaban ajustes del juez quedan en «necesita tu revisión»: decide tú (aceptar, rechazar o editar).` : "Ninguna pieza estaba esperando ajustes.";
        this.avisar(l.perdido === "corrupto" ? `El contador de correcciones del juez estaba dañado${l.copia ? ` y lo guardé aparte en ${path.basename(l.copia)}` : ""}. ${piezas}` : l.perdido ? `No pude leer el contador de correcciones del juez. ${piezas}` : `Falta el contador de correcciones del juez. ${piezas}`);
      }
      if (cambio) await this.guardar();
    });
  }
  ver(botId: string, runId: string): CicloPieza | undefined { const c = this.items.find(x => x.pieza === clavePieza(botId, runId)); return c && clonar(c); }
  resumen(botId: string, runId: string): ResumenCiclo { return resumenCiclo(this.items.find(x => x.pieza === clavePieza(botId, runId)), this.max); }
  /** Una vuelta AUTOMÁTICA del ciclo de la producción: se persiste ANTES de corregir. undefined = ya no quedan vueltas (no se corrige). */
  contarAutomatica(botId: string, runId: string): Promise<number | undefined> {
    return this.exclusivo(async () => {
      const c = this.crear(botId, runId);
      if (c.usadas >= c.max) return undefined;
      c.usadas++; c.estado = "corrigiendo"; c.at = this.ahora().toISOString();
      c.vueltas.push({ n: c.usadas, origen: "auto", at: c.at, estado: "hecha" });
      await this.guardar();
      return c.usadas;
    });
  }
  /**
   * Una vuelta MANUAL pedida desde la ficha. `n` es el número que la ficha mostró como siguiente: un segundo clic con el mismo número no descuenta
   * de nuevo (duplicada); una vuelta interrumpida se reintenta con su número sin descontar. Agotadas → rechazo con el motivo.
   */
  pedirManual(p: { botId: string; runId: string; n: number; origen: "persona" | "juez"; texto?: string }): Promise<RespuestaPedido> {
    return this.exclusivo(async () => {
      const c = this.crear(p.botId, p.runId);
      if (c.estado === "aceptada" || c.estado === "rechazada") return { ok: false, motivo: "La pieza ya se decidió: no se vuelve a corregir." };
      const previa = c.vueltas.find(v => v.n === p.n);
      if (previa) {
        if (previa.estado !== "interrumpida") return { ok: false, duplicada: true, motivo: `La corrección ${p.n} de ${c.max} ya se pidió (${previa.estado === "hecha" ? "ya corrió" : previa.estado}).` };
        Object.assign(previa, { estado: "corriendo", origen: p.origen, at: this.ahora().toISOString(), ...(p.texto ? { texto: p.texto } : {}) });
        c.estado = "corrigiendo"; await this.guardar();
        return { ok: true, n: p.n, reintento: true };
      }
      // 2026-11-30 (el autor): el tope de 4 vueltas acota al juez AUTÓNOMO; la persona puede devolver la pieza al juez cuantas veces quiera (nada bloquea).
      if (p.n !== c.usadas + 1) return { ok: false, duplicada: p.n <= c.usadas, motivo: "La ficha estaba desactualizada: actualiza la bandeja y vuelve a intentarlo." };
      c.usadas = p.n; c.estado = "corrigiendo"; c.at = this.ahora().toISOString();
      c.vueltas.push({ n: p.n, origen: p.origen, at: c.at, estado: "corriendo", ...(p.texto ? { texto: p.texto.slice(0, 2000) } : {}) });
      await this.guardar();
      return { ok: true, n: p.n, reintento: false };
    });
  }
  marcar(botId: string, runId: string, n: number, estado: EstadoVuelta): Promise<void> {
    return this.exclusivo(async () => { const v = this.items.find(x => x.pieza === clavePieza(botId, runId))?.vueltas.find(x => x.n === n); if (v && v.estado !== estado) { v.estado = estado; await this.guardar(); } });
  }
  /** Una vuelta en cola que se canceló (la persona detuvo el bot) no gasta: se devuelve el cupo. */
  devolverCupo(botId: string, runId: string, n: number): Promise<void> {
    return this.exclusivo(async () => {
      const c = this.items.find(x => x.pieza === clavePieza(botId, runId)); if (!c) return;
      const i = c.vueltas.findIndex(v => v.n === n && v.estado === "en-cola"); if (i < 0) return;
      c.vueltas.splice(i, 1); if (n === c.usadas) c.usadas--; await this.guardar();
    });
  }
  /** Cierre de una producción o de una decisión de la persona: estado y lo que el juez sigue observando. */
  cerrar(botId: string, runId: string, estado: EstadoCiclo, fallas: readonly Falla[] = []): Promise<void> {
    return this.exclusivo(async () => { const c = this.crear(botId, runId); c.estado = estado; c.fallas = clonar([...fallas]); c.at = this.ahora().toISOString(); await this.guardar(); });
  }
  /**
   * «Editar el video»: la persona trajo un MP4 corregido y el juez lo evaluó fuera del ciclo de vueltas. El resultado cierra o actualiza el ciclo de la pieza:
   * toda vuelta que quedó corriendo, en cola o interrumpida pasa a «hecha» (ya no se reintenta gratis) y queda el estado y lo que el juez sigue observando.
   * No gasta una vuelta: el corte lo trajo la persona.
   */
  cerrarPorEdicion(botId: string, runId: string, estado: EstadoCiclo, fallas: readonly Falla[] = []): Promise<void> {
    return this.exclusivo(async () => {
      const c = this.crear(botId, runId);
      for (const v of c.vueltas) if (v.estado !== "hecha") v.estado = "hecha";
      c.estado = estado; c.fallas = clonar([...fallas]); c.at = this.ahora().toISOString(); await this.guardar();
    });
  }
  /** Dónde vive la corrida y desde qué punto de control se retoma (cada relanzada deja uno nuevo). */
  asociar(botId: string, runId: string, o: { carpeta?: string; puntoId?: string }): Promise<void> {
    return this.exclusivo(async () => { const c = this.crear(botId, runId); if (o.carpeta) c.carpeta = o.carpeta; if (o.puntoId) c.puntoId = o.puntoId; await this.guardar(); });
  }
  sumarGasto(botId: string, runId: string, usd: number | undefined): Promise<void> {
    if (typeof usd !== "number" || !Number.isFinite(usd) || usd <= 0) return Promise.resolve();
    return this.exclusivo(async () => { const c = this.crear(botId, runId); c.gastoUsd = Math.round(((c.gastoUsd ?? 0) + usd) * 1e6) / 1e6; await this.guardar(); });
  }
}

// ---------------------------------------------------------------- relanzar desde la ficha (concurrencia)
export interface PedidoCorreccion { botId: string; runId: string; n: number; origen: "persona" | "juez"; texto: string }
export interface DepsCorrector {
  corriendo(botId: string): boolean;
  /** Marca archivada o conflicto de marca: corta ANTES de contar o gastar. */
  bloqueo(botId: string, runId: string): string | undefined;
  /** undefined = la corrida se puede retomar; si no, el motivo (artefactos borrados, punto de control vencido…). */
  retomable(botId: string, runId: string): Promise<string | undefined>;
  /** Relanza el ciclo de ESA pieza retomando la corrida; resuelve cuando la corrida termina. */
  lanzar(p: PedidoCorreccion): Promise<void>;
  aviso?(s: string): void;
}
export type EstadoRespuesta = "lanzada" | "en-cola" | "duplicada" | "rechazada" | "respaldo";
export interface RespuestaCorreccion { estado: EstadoRespuesta; motivo: string; n?: number }

/** Un clic = una relanzada (idempotencia por pieza + número de vuelta); con el bot ocupado queda UNA en cola por bot; detener el bot vacía la cola. */
export class CorrectorPiezas {
  private cola = new Map<string, PedidoCorreccion>();
  private vivas = new Set<string>();
  constructor(private ciclos: CiclosJuez, private deps: DepsCorrector) {}
  enCola(botId: string): PedidoCorreccion | undefined { return this.cola.get(botId); }
  async pedir(p: PedidoCorreccion): Promise<RespuestaCorreccion> {
    const bl = this.deps.bloqueo(p.botId, p.runId);
    if (bl) return { estado: "rechazada", motivo: bl };
    const enCola = this.cola.get(p.botId);
    if (enCola) return { estado: "duplicada", motivo: enCola.runId === p.runId && enCola.n === p.n ? `La corrección ${p.n} ya está en cola.` : "Este bot ya tiene una corrección en cola: espera a que termine." };
    const no = await this.deps.retomable(p.botId, p.runId);
    if (no) return { estado: "respaldo", motivo: no };
    const r = await this.ciclos.pedirManual(p);
    if (!r.ok) return { estado: r.duplicada ? "duplicada" : "rechazada", motivo: r.motivo };
    const pedido = { ...p, n: r.n };
    if (this.deps.corriendo(p.botId) || this.vivas.has(p.botId)) {
      this.cola.set(p.botId, pedido);
      await this.ciclos.marcar(p.botId, p.runId, r.n, "en-cola");
      return { estado: "en-cola", n: r.n, motivo: `El bot está corriendo: la corrección ${r.n} queda en cola y parte al terminar.` };
    }
    this.iniciar(pedido);
    return { estado: "lanzada", n: r.n, motivo: `Corrección ${r.n} en curso: se rehace solo lo que el juez señaló y vuelve a evaluar.` };
  }
  private iniciar(p: PedidoCorreccion): void {
    this.vivas.add(p.botId);
    void this.deps.lanzar(p)
      .then(() => this.ciclos.marcar(p.botId, p.runId, p.n, "hecha"), (e: Error) => { this.deps.aviso?.(`[juez] la corrección ${p.n} no terminó: ${e?.message ?? e}`); return this.ciclos.marcar(p.botId, p.runId, p.n, "interrumpida"); })
      .finally(() => { this.vivas.delete(p.botId); this.alTerminar(p.botId); });
  }
  /** El bot terminó una corrida: si había una corrección en cola, parte ahora. */
  alTerminar(botId: string): void {
    if (this.deps.corriendo(botId) || this.vivas.has(botId)) return;
    const p = this.cola.get(botId); if (!p) return;
    this.cola.delete(botId);
    void this.ciclos.marcar(p.botId, p.runId, p.n, "corriendo").then(() => this.iniciar(p));
  }
  /** Detener el bot cancela la corrección en cola (y devuelve su cupo). */
  async cancelar(botId: string): Promise<boolean> {
    const p = this.cola.get(botId); if (!p) return false;
    this.cola.delete(botId);
    await this.ciclos.devolverCupo(p.botId, p.runId, p.n);
    return true;
  }
}
