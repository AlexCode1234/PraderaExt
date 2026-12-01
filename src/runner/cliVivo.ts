/**
 * Procesos vivos del CLI de Claude (0.23.0). Claude Code tarda ~6 s en ARRANCAR (medido en este equipo, fijo por proceso): con un proceso por mensaje, cada turno del chat y
 * cada vuelta de un objetivo pagaban eso. Aquí un proceso persistente por conversación/bot usa la entrada y salida en flujo del programa
 * (`claude -p --input-format stream-json --output-format stream-json --verbose --session-id <uuid>`): los mensajes siguientes ya no pagan el arranque.
 *
 * Formato (documentación oficial: https://code.claude.com/docs/en/headless · https://code.claude.com/docs/en/agent-sdk/typescript · SDKUserMessage / SDKResultMessage / SDKSystemMessage):
 *  · entrada, una línea JSON por mensaje:  {"type":"user","message":{"role":"user","content":"…"},"parent_tool_use_id":null,"session_id":"<uuid>"}
 *  · interrupción (control):               {"type":"control_request","request_id":"…","request":{"subtype":"interrupt"}}
 *  · salida, una línea JSON por evento:    system/init · assistant · user · stream_event · control_response · result (`result`, `is_error`, `session_id`, `total_cost_usd`, `usage`, `modelUsage`)
 * El analizador tolera líneas partidas en varios trozos y eventos que no conoce (los ignora).
 *
 * Además: una RESERVA (un proceso ya arrancado y sin conversación para la próxima), topes de procesos vivos, cierre por inactividad, registro de pids para no dejar huérfanos
 * tras recargar la ventana, y recuperación si el proceso muere a mitad de turno (`--resume`; si no se puede, se reenvía el historial resumido).
 * Sin código del IDE: se prueba con CLI falsos.
 */
import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { randomUUID } from "node:crypto";
import { matarArbolPid } from "./ingreso";

// ---------------------------------------------------------------- lanzar el programa (Windows: los CLI son .cmd, hace falta shell y citar cada argumento)
/** Cita un argumento para la línea de cmd.exe. Rechaza lo que no se puede citar con seguridad (comillas, %, ^, &, |, <, >, !, saltos). */
export function citarArg(a: string): string {
  if (a === "") return '""';
  // eslint-disable-next-line no-control-regex
  if (/["%^&|<>!\r\n\x00]/.test(a)) throw new Error(`argumento no permitido para el programa: «${a.slice(0, 40)}»`);
  return /[\s()]/.test(a) || a.endsWith("\\") ? `"${a.endsWith("\\") ? a + "\\" : a}"` : a;
}
/** Lanza un CLI. En Windows arma la línea citada por su cuenta (no `shell:true` con la lista, que no cita nada). */
export function lanzarCli(bin: string, args: string[], o: SpawnOptions): ChildProcess {
  if (process.platform === "win32") return spawn(`${citarArg(bin)} ${args.map(citarArg).join(" ")}`, [], { ...o, shell: true, windowsHide: true });
  return spawn(bin, args, { ...o, windowsHide: true });
}

// ---------------------------------------------------------------- analizador del flujo de salida
export interface EventoCli { type?: string; subtype?: string; session_id?: string; [k: string]: unknown }
/** Junta trozos de salida y entrega las líneas JSON completas; una línea que no es JSON se descarta (la salida de diagnóstico del programa no es un evento). */
export class AnalizadorFlujo {
  private buf = ""; private dec = new StringDecoder("utf8");
  /** Líneas descartadas por no ser JSON de objeto (para el diagnóstico). */
  descartadas = 0;
  push(chunk: Buffer | string): EventoCli[] {
    this.buf += typeof chunk === "string" ? chunk : this.dec.write(chunk);
    if (this.buf.length > 8_000_000) this.buf = this.buf.slice(-1_000_000);          // una línea absurda no llena la memoria
    const out: EventoCli[] = []; let i: number;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const linea = this.buf.slice(0, i).replace(/\r$/, "").trim(); this.buf = this.buf.slice(i + 1);
      if (!linea) continue;
      try { const j = JSON.parse(linea); if (j && typeof j === "object" && !Array.isArray(j)) out.push(j as EventoCli); else this.descartadas++; } catch { this.descartadas++; }
    }
    return out;
  }
  /** Lo que quedó sin salto de línea al cerrar el proceso (un último evento puede venir sin él). */
  fin(): EventoCli[] { const r = this.buf.trim(); this.buf = ""; if (!r) return []; try { const j = JSON.parse(r); return j && typeof j === "object" && !Array.isArray(j) ? [j as EventoCli] : []; } catch { this.descartadas++; return []; } }
}
/** La línea de entrada para un mensaje de la persona. */
export const lineaUsuario = (texto: string, sessionId: string): string => JSON.stringify({ type: "user", message: { role: "user", content: texto }, parent_tool_use_id: null, session_id: sessionId }) + "\n";
export const lineaInterrupcion = (id = randomUUID()): string => JSON.stringify({ type: "control_request", request_id: id, request: { subtype: "interrupt" } }) + "\n";

export type CausaError = "muerte" | "cancelado" | "timeout" | "resultado" | "sincupo" | "arranque";
export class ErrorTurno extends Error { constructor(msg: string, readonly causa: CausaError, readonly evento?: EventoCli, readonly sinRespuesta = false) { super(msg); this.name = "ErrorTurno"; } }

export interface ResultadoTurno {
  /** El evento `result` entero (el que `parsear` convierte en texto, tokens y costo). */
  evento: EventoCli; sessionId: string;
  /** Milisegundos desde que se escribió el mensaje hasta el primer evento de la respuesta. */
  msPrimerEvento: number; ms: number;
  /** El proceso ya estaba arrancado (vivo o de la reserva) o hubo que lanzarlo para este turno. */
  origen: "vivo" | "reserva" | "nuevo" | "reanudado";
  /** Avisos de una línea para la persona (relanzado, historial reenviado). */
  avisos: string[];
  /** `info` del proceso que respondió. */
  info?: Record<string, unknown>;
}
export interface EspecProceso { bin: string; args: string[]; env: NodeJS.ProcessEnv; cwd?: string; sessionId: string; /** Datos de cómo se armó (modo, avisos, herramientas): viajan con el proceso, también cuando sale de la reserva. */ info?: Record<string, unknown>; /** Se llama al cerrar el proceso (borra los archivos temporales). */ limpiar?: () => Promise<void> | void }

export interface DepsVivo {
  lanzar?: (bin: string, args: string[], o: SpawnOptions) => ChildProcess;
  ahora?: () => number;
  /** Cuánto se espera el primer evento `system/init` al calentar; pasado ese tiempo, un proceso vivo se da por listo (el programa puede emitirlo recién con el primer mensaje). */
  calentamientoMs?: number;
  /** Cuánto se espera la interrupción de un turno antes de matar el proceso. */
  gracia?: number;
  /** Cuánto se espera el `result` del turno cancelado tras la confirmación de la interrupción. */
  confirmaMs?: number;
}
export type EstadoProceso = "arrancando" | "libre" | "ocupado" | "muerto";

/** Un proceso persistente. Un turno a la vez. */
export class ProcesoVivo {
  readonly creado: number; ultimoUso: number; turnos = 0; estado: EstadoProceso = "arrancando"; child?: ChildProcess;
  /** Milisegundos del lanzamiento al `system/init` (si el programa lo emitió antes del primer mensaje). */
  msArranque?: number;
  /** El proceso murió o se mató: la próxima vez hay que reanudar la conversación. */
  muerto = false;
  /** Última memoria residente medida (bytes). */
  memoria?: number;
  private an = new AnalizadorFlujo();
  private listoRes!: (v: boolean) => void; private listoP: Promise<boolean>;
  private turnoAct?: { resolve: (r: EventoCli) => void; reject: (e: ErrorTurno) => void; primero?: number; t0: number; onEvento?: (e: EventoCli) => void };
  private cancelando?: { fin: () => void; confirmado: () => void };
  private ahora: () => number; private lanzar: (bin: string, args: string[], o: SpawnOptions) => ChildProcess;
  private errTexto = "";

  constructor(readonly spec: EspecProceso, readonly marca: string, private deps: DepsVivo = {}) {
    this.ahora = deps.ahora ?? Date.now; this.lanzar = deps.lanzar ?? lanzarCli;
    this.creado = this.ultimoUso = this.ahora();
    this.listoP = new Promise(r => { this.listoRes = r; });
  }
  get sessionId() { return this.spec.sessionId; }
  get pid() { return this.child?.pid; }
  get vivo() { return !this.muerto && this.estado !== "muerto"; }
  get libre() { return this.vivo && this.estado === "libre"; }
  /** Lo que el programa escribió por stderr (recortado): solo para explicar un fallo de arranque. */
  get stderr() { return this.errTexto; }

  iniciar(): this {
    const t0 = this.ahora();
    let child: ChildProcess;
    try { child = this.lanzar(this.spec.bin, this.spec.args, { cwd: this.spec.cwd, env: this.spec.env, stdio: ["pipe", "pipe", "pipe"] }); }
    catch (e) { this.cerrado(new ErrorTurno(`no pude lanzar el programa (${(e as Error).message})`, "arranque")); return this; }
    this.child = child;
    child.stdin?.on("error", () => { /* cerró antes de leer */ });
    child.stdout?.on("data", d => { for (const ev of this.an.push(d)) this.evento(ev, t0); });
    child.stderr?.on("data", d => { this.errTexto = (this.errTexto + String(d)).slice(-4000); });
    child.on("error", e => this.cerrado(new ErrorTurno(`no pude ejecutar el programa (${e.message})`, "arranque")));
    child.on("close", () => { for (const ev of this.an.fin()) this.evento(ev, t0); this.cerrado(new ErrorTurno("el proceso de la IA se cerró", "muerte")); });
    const espera = this.deps.calentamientoMs ?? 8000, tm = setTimeout(() => { if (this.estado === "arrancando" && this.vivo) { this.estado = "libre"; this.listoRes(true); } }, espera); tm.unref?.();
    void this.listoP.then(() => clearTimeout(tm));
    return this;
  }
  /** Se resuelve true cuando el proceso está listo (init o pasó el calentamiento sin morir) y false si murió antes. */
  listo(): Promise<boolean> { return this.listoP; }

  private evento(ev: EventoCli, t0: number) {
    if (ev.type === "system" && ev.subtype === "init") {
      if (this.msArranque === undefined) this.msArranque = this.ahora() - t0;
      if (this.estado === "arrancando") this.estado = "libre";
      this.listoRes(true);
    }
    if (this.cancelando && ev.type === "result") { this.cancelando.fin(); return; }
    if (this.cancelando && ev.type === "control_response") { this.cancelando.confirmado(); return; }          // el `result` del turno cancelado puede llegar justo después: se espera un instante para que no se cuele en el turno siguiente
    const t = this.turnoAct; if (!t) return;
    if (t.primero === undefined) t.primero = this.ahora() - t.t0;
    try { t.onEvento?.(ev); } catch { /* el observador no rompe el turno */ }
    if (ev.type === "result") { this.turnoAct = undefined; t.resolve(ev); }
  }
  private cerrado(e: ErrorTurno) {
    if (this.estado === "muerto") return;
    this.estado = "muerto"; this.muerto = true; this.listoRes(false);
    const t = this.turnoAct; this.turnoAct = undefined;
    this.cancelando?.fin();
    void Promise.resolve(this.spec.limpiar?.()).catch(() => undefined);
    if (t) t.reject(new ErrorTurno(e.message, e.causa, undefined, t.primero === undefined));
  }

  /** Un turno: escribe el mensaje y espera el evento `result`. Si el proceso muere antes, rechaza con causa «muerte». Cancelar interrumpe el turno SIN matar el proceso (salvo que no responda). */
  turno(texto: string, o: { signal?: AbortSignal; timeoutMs?: number; onEvento?: (e: EventoCli) => void } = {}): Promise<{ evento: EventoCli; msPrimerEvento: number; ms: number }> {
    if (!this.vivo) return Promise.reject(new ErrorTurno("el proceso ya no existe", "muerte", undefined, true));
    if (this.estado === "ocupado") return Promise.reject(new ErrorTurno("el proceso está en otro turno", "sincupo"));
    this.estado = "ocupado"; this.turnos++; this.ultimoUso = this.ahora();
    return new Promise((resolve, reject) => {
      const t0 = this.ahora(); let fin = false, timer: NodeJS.Timeout | undefined;
      const tr: NonNullable<ProcesoVivo["turnoAct"]> = {
        t0, onEvento: o.onEvento,
        resolve: ev => { if (fin) return; cerrarTurno(); libre(); resolve({ evento: ev, msPrimerEvento: tr.primero ?? this.ahora() - t0, ms: this.ahora() - t0 }); },
        reject: e => { if (fin) return; cerrarTurno(); reject(e); },
      };
      const cerrarTurno = () => { fin = true; if (timer) clearTimeout(timer); o.signal?.removeEventListener("abort", onAbort); };
      const libre = () => { if (this.vivo) { this.estado = "libre"; this.ultimoUso = this.ahora(); } };
      const interrumpido = (e: ErrorTurno) => { cerrarTurno(); if (this.turnoAct === tr) this.turnoAct = undefined; void this.interrumpir().then(() => { libre(); reject(e); }); };
      const onAbort = () => { if (!fin) interrumpido(new ErrorTurno("cancelado", "cancelado", undefined, true)); };
      this.turnoAct = tr;
      if (o.signal) { if (o.signal.aborted) return onAbort(); o.signal.addEventListener("abort", onAbort, { once: true }); }
      if (o.timeoutMs) timer = setTimeout(() => { if (!fin) interrumpido(new ErrorTurno(`sin respuesta tras ${Math.round(o.timeoutMs! / 1000)} s`, "timeout", undefined, true)); }, o.timeoutMs);
      try { this.child!.stdin!.write(lineaUsuario(texto, this.sessionId)); }
      catch { this.cerrado(new ErrorTurno("no pude escribirle al proceso", "muerte")); }
    });
  }

  /** Interrumpe el turno en curso. Si el programa no confirma en `gracia` ms, se mata (la conversación se reanuda después). */
  private interrumpir(): Promise<void> {
    if (!this.vivo) return Promise.resolve();
    return new Promise<void>(resolve => {
      let hecho = false;
      const fin = () => { if (hecho) return; hecho = true; clearTimeout(t); this.cancelando = undefined; resolve(); };
      const t = setTimeout(() => { if (hecho) return; void this.cerrar().then(fin); }, this.deps.gracia ?? 4000); t.unref?.();
      this.cancelando = { fin, confirmado: () => { const g = setTimeout(fin, this.deps.confirmaMs ?? 400); g.unref?.(); } };
      try { this.child!.stdin!.write(lineaInterrupcion()); } catch { void this.cerrar().then(fin); }
    });
  }

  /** Cierra el proceso (y su árbol). */
  async cerrar(): Promise<void> {
    const pid = this.pid;
    if (this.estado !== "muerto") { this.estado = "muerto"; this.muerto = true; this.listoRes(false); void Promise.resolve(this.spec.limpiar?.()).catch(() => undefined); }
    const t = this.turnoAct; this.turnoAct = undefined; t?.reject(new ErrorTurno("el proceso se cerró", "muerte", undefined, t.primero === undefined));
    try { this.child?.stdin?.end(); } catch { /* ya cerrado */ }
    await matarArbolPid(pid);
  }
}

// ---------------------------------------------------------------- el gestor: reserva, topes, inactividad, huérfanos, recuperación
export interface EspecVivo {
  /** Quién comparte la reserva: conexión + perfil + modo + modelo (si cambia el perfil, la reserva no sirve). */
  claveReserva: string;
  /** A qué conexión de IA pertenece (para mostrarlo en la interfaz). */
  conexion?: string;
  /** false = este uso no toma ni deja una reserva (objetivos y tarjetas: la reserva es para el próximo CHAT). */
  reserva?: boolean;
  /** Arma la especificación de un proceso (argumentos, entorno y archivos temporales NUEVOS). `reanudar` = id de la conversación a retomar. */
  armar(sessionId: string, reanudar: string | undefined, marca: string): Promise<EspecProceso>;
  /** El historial resumido de la conversación, para reenviarlo si no se puede reanudar. */
  historial?: () => string;
}
export interface PidReg { pid: number; marca: string; ts: number }
export interface DepsGestor extends DepsVivo {
  /** Dónde se anotan los pids vivos (el almacenamiento del IDE). */
  pids?: { leer(): PidReg[]; guardar(v: PidReg[]): PromiseLike<void> | void };
  /** La línea de comando de un pid, para comprobar que es nuestro antes de matarlo (undefined = ya no existe). */
  imagenDe?: (pid: number) => Promise<string | undefined>;
  matar?: (pid: number) => Promise<void>;
  /** Memoria residente (bytes) por pid, para mostrarla y elegir el tope. */
  memoria?: (pids: number[]) => Promise<Record<number, number>>;
  registro?: (linea: string) => void;
}
export interface OpcionesGestor { maxVivos: number; reserva: boolean; inactividadMs: number }
export const OPCIONES_VIVOS: OpcionesGestor = { maxVivos: 3, reserva: true, inactividadMs: 10 * 60_000 };
export interface VistaVivo { clave: string; conexion?: string; pid?: number; estado: EstadoProceso; edadMs: number; inactivoMs: number; turnos: number; memoriaBytes?: number; esReserva: boolean }
const PREFIJO_MARCA = "Pradera-vivo-";

export class GestorVivos {
  private vivos = new Map<string, { p: ProcesoVivo; esp: EspecVivo; claveReserva: string }>();
  private reserva?: { p: ProcesoVivo; esp: EspecVivo; claveReserva: string };
  private reponiendo?: Promise<void>;
  private reloj?: NodeJS.Timeout;
  private cerrando = 0; private apagado = false; private ultimaMedida = 0;
  /** Medidas (ms hasta el primer evento) con proceso vivo y con proceso nuevo, y arranques en frío: para elegir topes y ver el efecto real. */
  medidas = { vivo: [] as number[], reserva: [] as number[], nuevo: [] as number[], arranque: [] as number[] };
  /** Cuántos procesos se lanzaron en total (las pruebas cuentan arranques). */
  lanzados = 0;
  opciones: OpcionesGestor;
  constructor(private deps: DepsGestor = {}, opciones: Partial<OpcionesGestor> = {}) { this.opciones = { ...OPCIONES_VIVOS, ...opciones }; }
  private ahora() { return this.deps.ahora?.() ?? Date.now(); }
  private log(l: string) { try { this.deps.registro?.(`[cli vivo] ${l}`); } catch { /* el registro no rompe nada */ } }

  /** Cuántos procesos con conversación hay (sin la reserva). */
  get cantidad() { return [...this.vivos.values()].filter(x => x.p.vivo).length; }
  get hayReserva() { return !!this.reserva?.p.vivo; }
  tiene(clave: string) { return !!this.vivos.get(clave)?.p.vivo; }

  private async lanzar(esp: EspecVivo, sessionId: string, reanudar?: string): Promise<ProcesoVivo> {
    const marca = nuevaMarca(), spec = await esp.armar(sessionId, reanudar, marca);
    const p = new ProcesoVivo(spec, marca, this.deps).iniciar();
    this.lanzados++;
    void p.listo().then(ok => { if (ok && p.msArranque !== undefined) this.medidas.arranque.push(p.msArranque); });
    this.anotarPids();
    void p.child?.once?.("close", () => this.anotarPids());
    return p;
  }
  private anotarPids() {
    const v: PidReg[] = [...this.vivos.values(), ...(this.reserva ? [this.reserva] : [])].flatMap(x => (x.p.vivo && x.p.pid ? [{ pid: x.p.pid, marca: x.p.marca, ts: x.p.creado }] : []));
    try { void Promise.resolve(this.deps.pids?.guardar(v)).catch(() => undefined); } catch { /* sin registro */ }
  }

  /** Deja listo un proceso sin conversación para la próxima vez (si hay lugar y no hay ya uno igual). */
  async calentar(esp: EspecVivo): Promise<void> {
    if (!this.opciones.reserva || this.apagado || this.cerrando) return;
    if (this.reserva?.p.vivo && this.reserva.claveReserva === esp.claveReserva) return;
    if (this.reponiendo) return this.reponiendo;
    this.reponiendo = (async () => {
      try {
        const vieja = this.reserva; this.reserva = undefined;
        if (vieja) await vieja.p.cerrar();                                   // otro perfil: la reserva anterior ya no sirve
        if (this.apagado || this.cerrando) return;
        const p = await this.lanzar(esp, randomUUID());
        this.reserva = { p, esp, claveReserva: esp.claveReserva };
        this.anotarPids();
        this.log(`reserva calentando (pid ${p.pid ?? "?"})`);
      } finally { this.reponiendo = undefined; }
    })();
    return this.reponiendo;
  }
  /** La reserva se descarta (cambió el perfil o la conexión) y se recrea si hace falta. */
  async descartarReserva() { const r = this.reserva; this.reserva = undefined; if (r) await r.p.cerrar(); }

  private async asegurarLugar(): Promise<boolean> {
    let n = this.cantidad;
    if (n < this.opciones.maxVivos) return true;
    const libres = [...this.vivos.entries()].filter(([, x]) => x.p.libre).sort((a, b) => a[1].p.ultimoUso - b[1].p.ultimoUso);
    if (!libres.length) return false;
    const [k, x] = libres[0]; this.vivos.delete(k); await x.p.cerrar(); n--;
    this.log(`tope de ${this.opciones.maxVivos} procesos: cerré el menos usado`);
    return true;
  }

  /**
   * Un turno de la conversación `clave`. Usa el proceso vivo de esa conversación; si no hay, toma la reserva (sin pagar el arranque) o lanza uno; y repone la reserva por detrás.
   * Si el proceso muere a mitad de turno: se relanza con `--resume`; si eso falla, con el historial resumido. Lanza ErrorTurno «sincupo» si no hay lugar (el llamante usa un proceso por llamada).
   */
  async turno(clave: string, esp: EspecVivo, texto: string | ((nuevo: boolean) => string), o: { signal?: AbortSignal; timeoutMs?: number; onEvento?: (e: EventoCli) => void } = {}): Promise<ResultadoTurno> {
    if (this.apagado) throw new ErrorTurno("la extensión se está cerrando", "sincupo");
    const avisos: string[] = [];
    let ent = this.vivos.get(clave), origen: ResultadoTurno["origen"] = "vivo";
    if (ent && (!ent.p.vivo || ent.claveReserva !== esp.claveReserva)) { const x = ent; this.vivos.delete(clave); ent = undefined; await x.p.cerrar(); if (x.claveReserva !== esp.claveReserva) avisos.push("Cambió la configuración de la IA: empiezo un proceso nuevo."); }
    if (ent && !ent.p.libre) throw new ErrorTurno("esta conversación ya tiene un turno en curso", "sincupo");
    let tomadaReserva = false;
    if (!ent) {
      if (!(await this.asegurarLugar())) throw new ErrorTurno(`ya hay ${this.opciones.maxVivos} procesos vivos y todos están trabajando`, "sincupo");
      const r = esp.reserva === false ? undefined : this.reserva;
      if (r && r.p.vivo && r.claveReserva === esp.claveReserva) { this.reserva = undefined; ent = { p: r.p, esp, claveReserva: esp.claveReserva }; origen = "reserva"; tomadaReserva = true; }
      else ent = { p: await this.lanzar(esp, randomUUID()), esp, claveReserva: esp.claveReserva }, origen = "nuevo";
      this.vivos.set(clave, ent); this.anotarPids();
    }
    const antes = ent.p;
    if (this.opciones.reserva && esp.reserva !== false && (tomadaReserva || origen === "nuevo")) void this.calentar(esp).catch(() => undefined);   // reponer por detrás
    if (origen !== "vivo") { await antes.listo(); }                                                             // un proceso nuevo todavía arrancando: se espera (la reserva ya arrancó)
    const tx = (nuevo: boolean) => (typeof texto === "function" ? texto(nuevo) : texto);
    let res = await this.intentar(clave, ent, tx(origen !== "vivo"), o);
    if (res instanceof ErrorTurno) {
      if (res.causa !== "muerte") throw res;
      // murió a mitad de turno: relanzar y reanudar
      const sid = ent.p.sessionId;
      avisos.push("El proceso de la IA se cerró a mitad de turno: lo relanzo y retomo la conversación.");
      this.log(`murió a mitad de turno (sesión ${sid.slice(0, 8)}): reanudo`);
      this.vivos.delete(clave);
      let ok2: ProcesoVivo | undefined;
      try { ok2 = await this.lanzar(esp, sid, sid); } catch (e) { ok2 = undefined; this.log(`no pude relanzar: ${(e as Error).message}`); }
      let r2: Awaited<ReturnType<GestorVivos["intentar"]>> | undefined;
      if (ok2) { const e2 = { p: ok2, esp, claveReserva: esp.claveReserva }; this.vivos.set(clave, e2); r2 = await this.intentar(clave, e2, tx(true), o); }
      if (!r2 || r2 instanceof ErrorTurno) {
        if (r2 && r2.causa !== "muerte" && r2.causa !== "resultado") throw r2;
        avisos.push("No pude retomar la conversación del proceso anterior: le reenvío un resumen del historial.");
        this.log("la reanudación falló: reenvío el historial resumido");
        if (ok2) { this.vivos.delete(clave); await ok2.cerrar(); }
        const nuevo = await this.lanzar(esp, randomUUID()), e3 = { p: nuevo, esp, claveReserva: esp.claveReserva };
        this.vivos.set(clave, e3);
        const hist = esp.historial?.() ?? "";
        const base3 = tx(true), r3 = await this.intentar(clave, e3, hist ? `[Pradera · resumen de la conversación hasta aquí]\n${hist}\n[fin del resumen]\n\n${base3}` : base3, o);
        if (r3 instanceof ErrorTurno) throw r3;
        res = r3;
      } else res = r2;
      origen = "reanudado";
    }
    const r = res;
    if (origen === "vivo") this.medidas.vivo.push(r.msPrimerEvento); else if (origen === "reserva") this.medidas.reserva.push(r.msPrimerEvento); else this.medidas.nuevo.push(r.msPrimerEvento);
    this.log(`turno ${origen}: primer evento a los ${r.msPrimerEvento} ms · total ${r.ms} ms`);
    return { ...r, origen, avisos, info: this.vivos.get(clave)?.p.spec.info };
  }
  private async intentar(clave: string, ent: { p: ProcesoVivo }, texto: string, o: { signal?: AbortSignal; timeoutMs?: number; onEvento?: (e: EventoCli) => void }): Promise<Omit<ResultadoTurno, "origen" | "avisos"> | ErrorTurno> {
    try {
      const r = await ent.p.turno(texto, o);
      const ev = r.evento;
      if (ev.is_error === true || (typeof ev.subtype === "string" && ev.subtype.startsWith("error"))) {
        const txt = String(ev.result ?? (Array.isArray(ev.errors) ? (ev.errors as unknown[]).join("; ") : "") ?? "");
        // una conversación que no se puede reanudar llega como un resultado con error: el llamante decide si reenvía el historial
        throw new ErrorTurno(txt || "la IA devolvió un error", "resultado", ev);
      }
      return { evento: ev, sessionId: ent.p.sessionId, msPrimerEvento: r.msPrimerEvento, ms: r.ms };
    } catch (e) {
      if (e instanceof ErrorTurno) { if (e.causa === "muerte" && this.vivos.get(clave)?.p === ent.p) this.vivos.delete(clave); return e; }
      throw e;
    }
  }

  /** Cierra los procesos que llevan más de `inactividadMs` sin usarse (también la reserva). Las pruebas la llaman con un reloj falso. */
  async barrer(ahora = this.ahora()): Promise<number> {
    let n = 0;
    for (const [k, x] of [...this.vivos]) {
      if (!x.p.vivo) { this.vivos.delete(k); continue; }
      if (x.p.libre && ahora - x.p.ultimoUso >= this.opciones.inactividadMs) { this.vivos.delete(k); await x.p.cerrar(); n++; this.log(`cerré «${k}» por inactividad`); }
    }
    const r = this.reserva;
    if (r && (!r.p.vivo || ahora - r.p.creado >= this.opciones.inactividadMs)) { this.reserva = undefined; await r.p.cerrar(); n++; this.log("cerré la reserva por inactividad"); }
    if (n) this.anotarPids();
    if (ahora - this.ultimaMedida >= 60_000 && (this.cantidad || this.hayReserva)) { this.ultimaMedida = ahora; void this.medirMemoria(); }
    return n;
  }
  iniciarReloj(cadaMs = 30_000) { if (this.reloj) return; this.reloj = setInterval(() => void this.barrer().catch(() => undefined), cadaMs); this.reloj.unref?.(); }
  detenerReloj() { if (this.reloj) clearInterval(this.reloj); this.reloj = undefined; }

  /** Cierra la conversación `clave` (borrar la conversación, cambiar de bot): su proceso se cierra. */
  async cerrar(clave: string) { const x = this.vivos.get(clave); this.vivos.delete(clave); if (x) { await x.p.cerrar(); this.anotarPids(); } }
  /** «Cerrar procesos»: todo, reserva incluida. Nada queda vivo; la próxima conversación vuelve a lanzar lo que necesite. */
  async cerrarTodo(): Promise<number> {
    this.cerrando++;
    try {
      await this.reponiendo?.catch(() => undefined);
      const todos = [...this.vivos.values(), ...(this.reserva ? [this.reserva] : [])]; this.vivos.clear(); this.reserva = undefined;
      await Promise.all(todos.map(x => x.p.cerrar()));
      this.anotarPids();
      return todos.length;
    } finally { this.cerrando--; }
  }
  /** Desactivar la extensión: cierra todo y ya no acepta turnos ni reserva. */
  async apagar(): Promise<void> { this.apagado = true; this.detenerReloj(); await this.cerrarTodo(); }

  /** Para la interfaz: cuántos hay, con qué memoria y antigüedad. `medir` pide la memoria ahora (lanza una consulta del sistema); sin eso se usa la última medida. */
  async estado(medir = false): Promise<VistaVivo[]> {
    const todos: Array<[string, ProcesoVivo, boolean, string | undefined]> = [...[...this.vivos.entries()].map(([k, x]) => [k, x.p, false, x.esp.conexion] as [string, ProcesoVivo, boolean, string | undefined]), ...(this.reserva ? [["(reserva)", this.reserva.p, true, this.reserva.esp.conexion] as [string, ProcesoVivo, boolean, string | undefined]] : [])].filter(([, p]) => p.vivo);
    if (medir) await this.medirMemoria(todos.map(x => x[1]));
    const t = this.ahora();
    return todos.map(([clave, p, esReserva, conexion]) => ({ clave, conexion, pid: p.pid, estado: p.estado, edadMs: t - p.creado, inactivoMs: t - p.ultimoUso, turnos: p.turnos, memoriaBytes: p.memoria, esReserva }));
  }
  /** Mide la memoria residente de los procesos vivos y la deja en el registro (para elegir el tope de procesos). */
  async medirMemoria(ps: ProcesoVivo[] = [...this.vivos.values()].map(x => x.p).concat(this.reserva ? [this.reserva.p] : [])): Promise<void> {
    const vivos = ps.filter(p => p.vivo && p.pid); if (!vivos.length || !this.deps.memoria) return;
    try {
      const m = await this.deps.memoria(vivos.map(p => p.pid!));
      for (const p of vivos) if (m[p.pid!] !== undefined) p.memoria = m[p.pid!];
      this.log(`memoria residente: ${vivos.map(p => `${p.pid} ${p.memoria === undefined ? "?" : Math.round(p.memoria / 1048576) + " MB"}`).join(" · ")}`);
    } catch { /* sin medición */ }
  }

  /**
   * Al activar la extensión: los pids que quedaron anotados (la ventana se recargó o el IDE se cerró mal) se matan SOLO si siguen vivos Y su línea de comando lleva nuestra marca.
   * Un pid que ahora es de otro programa (el sistema reusó el número) no se toca. Devuelve los pids que mató.
   */
  async limpiarHuerfanos(): Promise<number[]> {
    const reg = this.deps.pids?.leer() ?? [], muertos: number[] = [];
    for (const r of reg) {
      if (!r || !Number.isInteger(r.pid) || r.pid <= 0 || typeof r.marca !== "string" || !r.marca.startsWith(PREFIJO_MARCA)) continue;
      let linea: string | undefined;
      try { linea = await this.deps.imagenDe?.(r.pid); } catch { linea = undefined; }
      if (!linea || !linea.includes(r.marca)) continue;                       // ya no existe, o es de otro: no se mata
      try { await (this.deps.matar ?? matarArbolPid)(r.pid); muertos.push(r.pid); } catch { /* ya no está */ }
    }
    try { await this.deps.pids?.guardar([]); } catch { /* sin registro */ }
    if (muertos.length) this.log(`limpié ${muertos.length} proceso(s) huérfano(s) de una sesión anterior`);
    return muertos;
  }
}
/** La marca que cada proceso lleva en su línea de comando (`--name Pradera-vivo-xxxx`), para reconocerlo al limpiar huérfanos. */
export const nombreDeMarca = (marca: string) => marca;
export const esMarcaNuestra = (m: string) => m.startsWith(PREFIJO_MARCA);
export const nuevaMarca = () => PREFIJO_MARCA + randomUUID().slice(0, 8);

/** La línea de comando de un pid (Windows: CIM; otros: ps). Se usa SOLO al activar, si hay pids anotados. */
export async function imagenDeProceso(pid: number): Promise<string | undefined> {
  const run = (cmd: string, args: string[]) => new Promise<string>(res => { let out = ""; try { const c = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }); c.stdout.on("data", d => (out += d)); c.on("error", () => res("")); c.on("close", () => res(out)); setTimeout(() => { try { c.kill(); } catch { /* ya terminó */ } res(out); }, 8000).unref(); } catch { res(""); } });
  if (!Number.isInteger(pid) || pid <= 0) return undefined;
  const out = process.platform === "win32"
    ? await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}' | Select-Object -ExpandProperty CommandLine)`])
    : await run("ps", ["-o", "args=", "-p", String(pid)]);
  return out.trim() || undefined;
}
/** Memoria residente (bytes) de varios pids, de una sola consulta. */
export async function memoriaDeProcesos(pids: number[]): Promise<Record<number, number>> {
  const ids = pids.filter(p => Number.isInteger(p) && p > 0); if (!ids.length) return {};
  return new Promise(res => {
    let out = ""; const m: Record<number, number> = {};
    try {
      const c = process.platform === "win32"
        ? spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.WorkingSet64)" }`], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] })
        : spawn("ps", ["-o", "pid=,rss=", "-p", ids.join(",")], { stdio: ["ignore", "pipe", "ignore"] });
      c.stdout.on("data", d => (out += d)); c.on("error", () => res(m));
      c.on("close", () => { for (const l of out.split(/\r?\n/)) { const [a, b] = l.trim().split(/\s+/).map(Number); if (a && Number.isFinite(b)) m[a] = process.platform === "win32" ? b : b * 1024; } res(m); });
      setTimeout(() => { try { c.kill(); } catch { /* listo */ } res(m); }, 8000).unref();
    } catch { res(m); }
  });
}
