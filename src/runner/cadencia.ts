import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { archivoRevisiones } from "./publicaciones";
import { canalesConCupos, aprobacionVencida, MOTIVO_APROBACION_VENCIDA, cuposDeCuentas, elegirParaCupo, fechaAnterior, fechaLocal, horasDeProduccion, planProduccion, topeEnEspera, ZONA_CHILE, type BotDeCuenta, type CadenciaBot, type PiezaAgenda, type RegistroCupo } from "../cadencia";
import { NOMBRES_REDES_VIDEO, huellaImagenes, type MedioPublicacion, type RedVideo } from "../publicaciones";

/**
 * COLA DE CUPOS (2026-11-28): piezas que esperan su cupo por bot y canal, y el registro de cada cupo (enviado / hueco / fallido / incierto).
 * Persistida en `cadencia.json` junto a la bandeja de publicaciones, con escritura atómica y WRITE-AHEAD: el cupo se anota «enviando» ANTES de enviar,
 * así un reinicio del IDE a mitad de día no duplica (al recargar queda «incierto», nunca se reintenta solo) ni pierde (lo ya anotado se relee).
 * El envío real va por `enviar` = FlowRunner.enviarPiezaEnRed (doble envío, conflicto de marca, marca archivada, red apagada, envío incierto).
 * Sin vscode: lo prueban los unitarios con reloj simulado y dobles de envío.
 */
export interface PiezaEnEspera extends PiezaAgenda {
  bot: string; runId: string; stepId: string; tarjeta: string;
  medios: MedioPublicacion[];
  marcaId?: string; marcaNombre?: string; cuentaId?: string; atribucionMusica?: string;
  /** Huella del video: misma pieza + red = un solo registro en espera (retomar una corrida no la duplica). */ hash: string;
}
export interface EstadoCadencia { espera: PiezaEnEspera[]; cupos: Record<string, RegistroCupo>; producciones: Record<string, { at: string; estado: "lanzada" | "omitida"; motivo?: string }> }
export interface ArchivoCadencia {
  leer(): Promise<EstadoCadencia>; guardar(e: EstadoCadencia): Promise<void>; copiar(m: MedioPublicacion, id: string, i: number): Promise<string>; hash(f: string): Promise<string>; borrar(id: string): Promise<void>;
  /** Reclamo ATÓMICO de un cupo, una producción o una corrida por horario entre ventanas de VS Code (archivo creado con «wx»): solo una lo gana. */
  reclamar(clave: string): Promise<boolean>;
  /**
   * Limpieza de reclamos viejos: borra los que llevan una fecha «AAAA-MM-DD» anterior a `antesDe` (cupos, producciones, corridas por horario).
   * Los de «Publicar ahora» (`ahora|<pieza>`) no llevan fecha y se conservan: son los que impiden enviar dos veces la misma pieza. Devuelve cuántos borró.
   */
  limpiarReclamos?(antesDe: string): Promise<number>;
  /**
   * «ocupado entre ventanas»: marca de corrida en curso de un bot, en la misma carpeta de reclamos (archivo `corre-<sha1 del bot>` creado con «wx»).
   * La deja la ventana que corre el bot y la quita al terminar; otra ventana la lee para saber que el bot está ocupado. Una marca de un proceso que ya no
   * existe, o de más de `MARCA_CORRE_VIGENTE_MS`, está vencida y se reemplaza.
   */
  marcarCorre?(botId: string, ventana: string): Promise<boolean>;
  soltarCorre?(botId: string, ventana: string): Promise<void>;
  leerCorre?(botId: string): Promise<MarcaCorre | undefined>;
}
export interface MarcaCorre { botId: string; ventana: string; pid: number; desde: string }
/** Una corrida colgada no bloquea para siempre: pasado este tiempo la marca se da por vencida. */
export const MARCA_CORRE_VIGENTE_MS = 3 * 3600_000;
const procesoVivo = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };
/** ¿La marca sigue vigente? Pura salvo la consulta al proceso (los unitarios inyectan `vivo`). */
export function marcaVigente(m: MarcaCorre | undefined, ahora = Date.now(), vivo: (pid: number) => boolean = procesoVivo): boolean {
  return !!m && ahora - Date.parse(m.desde) < MARCA_CORRE_VIGENTE_MS && vivo(m.pid);
}
const vacio = (): EstadoCadencia => ({ espera: [], cupos: {}, producciones: {} });
const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function archivoCadencia(dir: string): ArchivoCadencia {
  const file = path.join(dir, "cadencia.json"), copias = path.join(dir, "cadencia"), io = archivoRevisiones(copias);
  return {
    async leer() { try { return { ...vacio(), ...JSON.parse(await fs.readFile(file, "utf8")) }; } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return vacio(); throw new Error("No pude leer la cola de cupos de publicación."); } },
    async guardar(e) {
      await fs.mkdir(dir, { recursive: true }); const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`; await fs.writeFile(tmp, JSON.stringify(e));
      // Windows: renombrar sobre un archivo que otra ventana está leyendo da EPERM/EBUSY por un instante; se reintenta antes de rendirse.
      for (let i = 0; ; i++) {
        try { await fs.rename(tmp, file); return; }
        catch (err) { const c = (err as NodeJS.ErrnoException).code; if (i >= 20 || !["EPERM", "EBUSY", "EACCES"].includes(c ?? "")) { await fs.rm(tmp, { force: true }); throw err; } await new Promise(r => setTimeout(r, 25 * (i + 1))); }
      }
    },
    copiar: (m, id, i) => io.copiar(m, id, i), hash: f => io.hash(f),
    async borrar(id) { if (/^[0-9a-f-]{36}$/i.test(id)) await fs.rm(path.join(copias, id), { recursive: true, force: true }); },
    async reclamar(clave) {
      const d = path.join(dir, "cadencia-reclamos"); await fs.mkdir(d, { recursive: true });
      try { await fs.writeFile(path.join(d, createHash("sha1").update(clave).digest("hex")), clave, { flag: "wx" }); return true; }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") return false; throw e; }
    },
    async marcarCorre(botId, ventana) {
      const d = path.join(dir, "cadencia-reclamos"), f = path.join(d, `corre-${createHash("sha1").update(botId).digest("hex")}`); await fs.mkdir(d, { recursive: true });
      const marca: MarcaCorre = { botId, ventana, pid: process.pid, desde: new Date().toISOString() };
      for (let i = 0; i < 2; i++) {
        try { await fs.writeFile(f, JSON.stringify(marca), { flag: "wx" }); return true; }
        catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
          const otra = await this.leerCorre!(botId);
          if (otra?.ventana === ventana) return true;
          if (marcaVigente(otra)) return false;
          await fs.rm(f, { force: true });                                       // vencida (proceso muerto o más de 3 h): se reemplaza
        }
      }
      return false;
    },
    async soltarCorre(botId, ventana) {
      const f = path.join(dir, "cadencia-reclamos", `corre-${createHash("sha1").update(botId).digest("hex")}`);
      const m = await this.leerCorre!(botId); if (m?.ventana === ventana) await fs.rm(f, { force: true });
    },
    async leerCorre(botId) {
      try { return JSON.parse(await fs.readFile(path.join(dir, "cadencia-reclamos", `corre-${createHash("sha1").update(botId).digest("hex")}`), "utf8")) as MarcaCorre; } catch { return undefined; }
    },
    async limpiarReclamos(antesDe) {
      const d = path.join(dir, "cadencia-reclamos"); let n = 0;
      for (const f of await fs.readdir(d).catch(() => [] as string[])) {
        if (!/^[0-9a-f]{40}$/.test(f)) continue;                                  // solo los archivos que crea `reclamar`
        const clave = await fs.readFile(path.join(d, f), "utf8").catch(() => "");
        if (clave.startsWith("ahora|")) continue;
        const fecha = clave.match(/(?:^|\|)(\d{4}-\d{2}-\d{2})/)?.[1];
        if (fecha && fecha < antesDe) { await fs.rm(path.join(d, f), { force: true }); n++; }
      }
      return n;
    },
  };
}

export interface BotCadencia extends BotDeCuenta { id: string; name: string; cadencia?: CadenciaBot; /** Nombre de la marca si está archivada: ningún cupo corre. */ archivada?: string; /** El bot tiene horario propio: la cadencia no lanza producciones extra. */ conHorario?: boolean;
  /** Redes con tarjeta de publicación en su plantilla. Sin ella para un canal con cupos, el tick NUNCA lo produce (defensa estructural). */ tarjetaPara?: readonly RedVideo[];
  /**
   * Cuentas de la MARCA activa del bot por red (r4). Ausente = el bot no tiene marca (o está archivada): la cola nunca lo produce. Un canal con cupos solo
   * produce si la marca tiene cuenta en esa red Y la plantilla publica de verdad en ella (defensa en el punto de lanzamiento, independiente de la migración).
   */
  cuentasMarca?: Partial<Record<RedVideo, string>> }
/** ¿Puede la cola de cupos lanzar una producción de este bot? Devuelve el motivo si no. Pura: la usan el tick y los unitarios. */
export function motivoNoProducir(b: BotCadencia): string | undefined {
  const canales = canalesConCupos(b.cadencia);
  if (!canales.length) return "sin cupos";
  if (b.archivada) return `la marca «${b.archivada}» está archivada`;
  if (!b.cuentasMarca) return "el bot no tiene marca activa: la cadencia no lo produce";
  const ok = canales.filter(r => b.tarjetaPara?.includes(r) && !!b.cuentasMarca?.[r]);
  if (ok.length) return undefined;
  return canales.map(r => !b.tarjetaPara?.includes(r) ? `su plantilla no publica en ${NOMBRES_REDES_VIDEO[r]}` : `su marca no tiene cuenta de ${NOMBRES_REDES_VIDEO[r]}`).join("; ");
}
export interface DepsTick {
  ahora: Date; bots: readonly BotCadencia[]; zona?: string;
  /** Regla única de canal listo (canalListo.ts) para el bot y la red, leída en el momento del cupo. */
  canalListo(botId: string, red: RedVideo): Promise<{ listo: boolean; motivo?: string }>;
  /** El envío real (FlowRunner.enviarPiezaEnRed). Lanza si una guardia lo impide. */
  enviar(pieza: PiezaEnEspera, red: RedVideo): Promise<string>;
  /** Lanza una producción del bot (FlowRunner.run por horario). */
  producir?(botId: string): Promise<void>;
  aviso?(m: string): void;
}
export interface NuevaEspera { botId: string; bot: string; runId: string; stepId: string; tarjeta: string; red: RedVideo; titulo?: string; texto: string; medios: MedioPublicacion[]; requierePersona: boolean; aprobadaPor?: "juez" | "directo" | "auto"; marcaId?: string; marcaNombre?: string; cuentaId?: string; tope?: number; /** Texto alternativo de la imagen. */ alt?: string; /** Atribución de la música (CC BY) que el envío suma al texto. */ atribucionMusica?: string }

export class ColaCupos {
  private e: EstadoCadencia = vacio();
  private serial: Promise<unknown> = Promise.resolve();
  /** `reloj`: la hora de las aprobaciones y de la entrada a la cola (los unitarios la simulan junto con el tick). */
  constructor(private io: ArchivoCadencia, private cambio: () => void = () => {}, private reloj: () => Date = () => new Date()) {}
  private exclusivo<T>(f: () => Promise<T>): Promise<T> { const job = this.serial.then(f); this.serial = job.catch(() => undefined); return job; }
  private async guardar() { await this.io.guardar(this.e); this.cambio(); }
  /** Otra ventana de VS Code comparte el archivo: cada operación que escribe parte de lo que hay en disco. */
  private async refrescar() { this.e = await this.io.leer(); }
  get estado(): EstadoCadencia { return clonar(this.e); }
  /**
   * Reclamo atómico de una corrida por horario entre ventanas de VS Code (mismo mecanismo que cupos y producciones). Clave = bot + flujo + minuto programado:
   * la ventana que pierde no corre. Sin reclamo posible (disco) corre igual que antes: no se pierde una corrida por un error de disco.
   */
  async reclamarCorrida(botId: string, flujo: string, minuto: Date): Promise<boolean> {
    const m = new Date(Math.round(+minuto / 60_000) * 60_000).toISOString().slice(0, 16);
    return this.io.reclamar(`cron|${botId}|${flujo}|${m}`);
  }
  /** marca de corrida en curso entre ventanas (sin soporte en el archivo: nadie más la ve y se corre como antes). */
  marcarCorre(botId: string, ventana: string): Promise<boolean> { return this.io.marcarCorre?.(botId, ventana) ?? Promise.resolve(true); }
  soltarCorre(botId: string, ventana: string): Promise<void> { return this.io.soltarCorre?.(botId, ventana) ?? Promise.resolve(); }
  /** La marca de OTRA ventana que sigue vigente (undefined = nadie más lo corre). */
  async otraVentanaCorre(botId: string, ventana: string): Promise<MarcaCorre | undefined> { const m = await this.io.leerCorre?.(botId); return m && m.ventana !== ventana && marcaVigente(m) ? m : undefined; }
  /** Reclamo atómico genérico entre ventanas con el mismo mecanismo (órdenes externas, RSS y correo). La clave debe llevar una fecha «|AAAA-MM-DD…» para que la limpieza la quite. */
  reclamarClave(clave: string): Promise<boolean> { return this.io.reclamar(clave); }
  /** Igual para un archivo que llegó a una carpeta vigilada (cada ventana vigila la misma carpeta): bot + flujo + archivo + su fecha de modificación. */
  async reclamarArchivo(botId: string, flujo: string, archivo: string, modificado: Date): Promise<boolean> {
    return this.io.reclamar(`carpeta|${botId}|${flujo}|${modificado.toISOString()}|${createHash("sha1").update(path.resolve(archivo).toLowerCase()).digest("hex")}`);
  }
  /** Lee lo persistido. Un cupo o una pieza que estaba «enviando» al cerrarse el IDE queda incierto: no se reenvía solo. */
  async cargar() {
    return this.exclusivo(async () => {
      this.e = await this.io.leer();
      let cambio = false;
      for (const r of Object.values(this.e.cupos)) if (r.estado === "enviando") { r.estado = "incierto"; r.motivo = "VS Code se cerró durante el envío. Revisa la red."; cambio = true; }
      for (const p of this.e.espera) if (p.estado === "enviando") { p.estado = "fallida"; p.motivo = "VS Code se cerró durante el envío: revisa la red antes de volver a ponerla en la cola."; cambio = true; }
      if (cambio) await this.guardar();
      // reclamos de más de 7 días: ningún tick los vuelve a mirar (solo ayer y hoy); los de «Publicar ahora» se conservan siempre
      await this.io.limpiarReclamos?.(fechaLocal(+this.reloj() - 7 * 86_400_000)).catch(() => 0);
    });
  }
  /** Piezas en espera de un bot (corridas distintas): lo que mide el tope. */
  enEspera(botId: string, red?: RedVideo): number { return new Set(this.e.espera.filter(p => p.botId === botId && p.estado === "espera" && (!red || p.red === red)).map(p => p.runId)).size; }
  /**
   * La red de una pieza recién producida pasa a la cola (no sale ahora). Idempotente por bot + red + huella del video. Copia el video y verifica su huella.
   * Si ya hay `tope` piezas de ese canal en espera, no suma otra (no se acumula lo que nadie aprobó). Devuelve la pieza o el motivo.
   */
  async guardarEnEspera(n: NuevaEspera): Promise<{ pieza?: PiezaEnEspera; motivo?: string; /** true = entró ahora (no estaba ya en la cola). */ nueva?: boolean }> {
    return this.exclusivo(async () => {
      await this.refrescar();
      // medio principal: el video (Homura) o, si no hay, la imagen (láminas de lunita). Su huella es la del doble envío.
      const video = n.medios.find(m => m.tipo === "video") ?? n.medios.find(m => m.tipo === "imagen");
      // B1 (Reze): un post de LinkedIn de solo texto también espera aprobación y cupo; su huella es la del texto.
      const originales = await Promise.all(n.medios.map(async m => {
        const hash = await this.io.hash(m.archivo);
        if (m.hash && m.hash !== hash) throw new Error("El archivo cambió desde el dictamen. Vuelve a evaluar la pieza.");
        return { ...m, hash };
      }));
      const hash = huellaImagenes(originales) ?? (video ? originales[n.medios.indexOf(video)].hash : createHash("sha256").update("texto:" + n.texto.trim()).digest("hex"));
      const previa = this.e.espera.find(p => p.botId === n.botId && p.red === n.red && p.hash === hash && p.estado !== "descartada");
      if (previa) return { pieza: clonar(previa), nueva: false };
      const tope = n.tope ?? Infinity;
      if (this.enEspera(n.botId, n.red) >= tope) return { motivo: `${NOMBRES_REDES_VIDEO[n.red]}: ya hay ${tope} piezas esperando su cupo; esta no se suma.` };
      const id = randomUUID(), medios: MedioPublicacion[] = [];
      for (const [i, m] of originales.entries()) {
        const h = m.hash;
        const archivo = await this.io.copiar(m, id, i);
        if (await this.io.hash(archivo) !== h) throw new Error("El archivo cambió mientras se guardaba para su cupo. Vuelve a intentarlo.");
        medios.push({ ...m, archivo, hash: h, nombre: m.nombre ?? path.basename(m.archivo) });
      }
      const at = this.reloj().toISOString();
      const p: PiezaEnEspera = { id, botId: n.botId, bot: n.bot, runId: n.runId, stepId: n.stepId, tarjeta: n.tarjeta, red: n.red, titulo: n.titulo, texto: n.texto, medios, hash, tipo: !video ? "texto" : video.tipo === "imagen" ? "imagen" : "video", ...(n.alt ? { alt: n.alt } : {}), requierePersona: n.requierePersona,
        ...(n.aprobadaPor && !n.requierePersona ? { aprobadaPor: n.aprobadaPor, aprobadaEn: at } : {}), at, estado: "espera",
        ...(n.marcaId ? { marcaId: n.marcaId, marcaNombre: n.marcaNombre } : {}), ...(n.cuentaId ? { cuentaId: n.cuentaId } : {}), ...(n.atribucionMusica ? { atribucionMusica: n.atribucionMusica } : {}) };
      this.e.espera.push(p); await this.guardar();
      return { pieza: clonar(p), nueva: true };
    });
  }
  /** La persona aprueba la pieza para su cupo (con el texto final, si lo editó). Única forma de que salga una pieza de un canal con revisión humana. */
  async aprobar(id: string, texto?: string) {
    return this.exclusivo(async () => {
      await this.refrescar();
      const p = this.e.espera.find(x => x.id === id);
      if (!p || p.estado !== "espera") throw new Error("Esa pieza ya no está esperando su cupo. Actualiza la agenda.");
      const t = texto === undefined ? undefined : String(texto).trim().slice(0, 5000);
      if (t !== undefined && !t) throw new Error("El texto no puede quedar vacío.");
      if (t && t !== p.texto) { p.texto = t; p.textoEditado = true; }
      if (p.motivo === MOTIVO_APROBACION_VENCIDA) delete p.motivo;
      p.aprobadaPor = "persona"; p.aprobadaEn = this.reloj().toISOString(); await this.guardar();
    });
  }
  /**
   * La pieza (bot + corrida) fue rechazada, devuelta al juez o quedó «necesita tu revisión»: lo que esperaba su cupo NO sale.
   * La versión corregida, si llega, entra como pieza nueva (otra huella). Devuelve cuántas se descartaron.
   */
  async descartarPieza(botId: string, runId: string, motivo: string): Promise<number> {
    return this.exclusivo(async () => {
      await this.refrescar();
      const ps = this.e.espera.filter(p => p.botId === botId && p.runId === runId && (p.estado === "espera" || p.estado === "fallida"));
      for (const p of ps) { p.estado = "descartada"; p.motivo = motivo; p.medios = p.medios.map(m => ({ ...m, archivo: "" })); }
      if (ps.length) { await this.guardar(); for (const p of ps) await this.io.borrar(p.id).catch(() => undefined); }
      return ps.length;
    });
  }
  /**
   * Pieza cuyo bot ya no tiene cupos en ese canal (quedó en la cola en 0.36.24): al aprobarla la persona (con la confirmación del IDE) se publica
   * de inmediato por el envío real, UNA vez (reclamo atómico + «enviando» en disco antes de enviar). Nunca sale sola.
   */
  async enviarAhora(id: string, texto: string | undefined, enviar: (p: PiezaEnEspera) => Promise<string>): Promise<string> {
    return this.exclusivo(async () => {
      await this.refrescar();
      const p = this.e.espera.find(x => x.id === id);
      if (!p || p.estado !== "espera") throw new Error("Esa pieza ya no está esperando. Actualiza la agenda.");
      if (!await this.io.reclamar(`ahora|${id}`)) throw new Error("Esa pieza ya se está enviando o se envió.");
      const t = texto === undefined ? undefined : String(texto).trim().slice(0, 5000);
      if (t) p.texto = t;
      p.aprobadaPor = "persona"; p.aprobadaEn = this.reloj().toISOString(); p.estado = "enviando"; await this.guardar();
      const enviada = clonar(p);
      let r: string | undefined, err: string | undefined;
      try { r = await enviar(clonar(enviada)); } catch (e) { err = e instanceof Error ? e.message : String(e); }
      await this.refrescar();
      const enDisco = this.e.espera.find(x => x.id === id);
      if (enDisco) { enDisco.estado = err ? "fallida" : "enviada"; if (err) enDisco.motivo = err; }
      await this.guardar();
      if (err) throw new Error(err);
      return r!;
    });
  }
  /** La persona la descarta: no sale y sus copias se borran. */
  async descartar(id: string) {
    return this.exclusivo(async () => {
      await this.refrescar();
      const p = this.e.espera.find(x => x.id === id);
      if (!p || p.estado === "enviando" || p.estado === "enviada") throw new Error("Esa pieza no se puede descartar ahora.");
      p.estado = "descartada"; p.motivo = "Descartada por ti: no se publicó."; p.medios = p.medios.map(m => ({ ...m, archivo: "" }));
      await this.guardar(); await this.io.borrar(id).catch(() => undefined);
    });
  }
  /** Una pieza que falló vuelve a la cola (la persona revisó la red). Las guardias de envío incierto siguen valiendo en el envío. */
  async reencolar(id: string) {
    return this.exclusivo(async () => {
      await this.refrescar();
      const p = this.e.espera.find(x => x.id === id);
      if (!p || p.estado !== "fallida") throw new Error("Esa pieza no está fallida.");
      p.estado = "espera"; delete p.motivo; await this.guardar();
    });
  }

  /**
   * Una vuelta del publicador (el motor la llama cada minuto; los unitarios con reloj simulado). Los cupos son POR CUENTA de destino (`cuposDeCuentas`):
   * dos bots sobre la misma cuenta de LinkedIn comparten sus horas (08:30 y 20:30 = 2 envíos al día, no 4). Marca archivada = sus bots no cuentan.
   *  - cupo aún no llega → nada · ventana vencida sin registro → HUECO «ventana vencida» · dentro de la ventana → la aprobada más antigua del titular
   *    (o del siguiente bot de la cuenta, registrado como «cedido») y la envía.
   *  - sin pieza aprobada → HUECO con motivo · canal no listo → HUECO con el motivo de canalListo.
   * Un cupo = un envío: reclamo atómico y «enviando» en disco ANTES de enviar. También lanza las producciones de los bots sin horario propio (tope en espera).
   */
  async tick(d: DepsTick): Promise<void> {
    // las producciones se lanzan FUERA de la sección exclusiva. Antes se esperaban dentro: una corrida de 30 min (Lia, 2026-11-28) frenaba toda la cola,
    // y una que llegara a dejar su pieza en espera (`guardarEnEspera` usa la misma sección) se habría quedado esperándose a sí misma.
    const lanzar = await this.exclusivo(() => this.vuelta(d));
    for (const id of lanzar) void d.producir?.(id).catch(e => d.aviso?.(`[cadencia] ${d.bots.find(b => b.id === id)?.name ?? id}: no pudo producir: ${(e as Error).message}`));
  }
  private async vuelta(d: DepsTick): Promise<string[]> {
    const lanzar: string[] = [];
    {
      await this.refrescar();
      const ahora = +d.ahora, zona = d.zona ?? ZONA_CHILE, hoy = fechaLocal(ahora, zona);
      // H7: una aprobación de más de 48 horas sin salir vence: la pieza vuelve a esperar tu aprobación, con el motivo visible
      const vencidas = this.e.espera.filter(p => aprobacionVencida(p, ahora));
      for (const p of vencidas) { delete p.aprobadaPor; delete p.aprobadaEn; p.requierePersona = true; p.motivo = MOTIVO_APROBACION_VENCIDA; }
      if (vencidas.length) await this.guardar();
      const activos = d.bots.filter(b => !b.archivada && b.cadencia), nombre = (id: string) => activos.find(b => b.id === id)?.name ?? id;
      const cupos = [...cuposDeCuentas(activos, fechaAnterior(hoy), zona), ...cuposDeCuentas(activos, hoy, zona)].sort((x, y) => x.inicio - y.inicio);
      for (const c of cupos) {
        if (this.e.cupos[c.clave] || c.legadas?.some(k => this.e.cupos[k]) || ahora < c.inicio) continue;      // claves de 0.36.24/25: el mismo cupo no se usa dos veces
        const at = new Date(ahora).toISOString(), titular = c.orden[0], vencida = ahora > c.fin;
        // Pieza para el cupo: la del titular o la aprobada más antigua de otro bot de la cuenta; un bot con el canal sin conexión se salta (QA 2026-11-28).
        const sinCanal = new Set<string>(); let motivoCanal: string | undefined;
        let eleccion = elegirParaCupo(c, this.e.espera, new Set(), new Set(), ahora);
        while (eleccion.pieza) {
          const canal = await d.canalListo(eleccion.botId, c.red).catch(e => ({ listo: false, motivo: (e as Error).message }));
          if (canal.listo) break;
          sinCanal.add(eleccion.botId); motivoCanal ??= canal.motivo ?? `${NOMBRES_REDES_VIDEO[c.red]} no está lista`;
          eleccion = elegirParaCupo(c, this.e.espera, new Set(), sinCanal, ahora);
        }
        const { pieza, botId, cedido } = eleccion;
        // mientras la ventana siga abierta, un cupo sin pieza lista ESPERA (la Agenda lo muestra); el hueco se registra solo al vencer.
        if (!pieza || vencida) {
          if (!vencida) continue;
          const porAprobar = this.e.espera.filter(p => c.orden.includes(p.botId) && p.red === c.red && p.estado === "espera" && p.requierePersona && p.aprobadaPor !== "persona").length;
          const motivo = pieza ? "ventana vencida (no se envía tarde)" : motivoCanal ?? (porAprobar ? `sin pieza aprobada (${porAprobar} esperando tu aprobación)` : "sin pieza aprobada");
          this.e.cupos[c.clave] = { estado: "hueco", at, botId: titular, titular, motivo }; await this.guardar(); continue;
        }
        // otra ventana ya tomó este cupo (con su clave de hoy o con una forma anterior de la cuenta: la clave cambia al autorizar una cuenta a mitad de día)
        let libre = true; for (const k of [c.clave, ...(c.legadas ?? [])]) if (!await this.io.reclamar(k)) { libre = false; break; }
        if (!libre) { await this.refrescar(); continue; }
        const quien = { botId, titular, ...(cedido ? { cedido } : {}) };
        this.e.cupos[c.clave] = { estado: "enviando", at, piezaId: pieza.id, titulo: pieza.titulo, ...quien };
        pieza.estado = "enviando"; await this.guardar();
        if (cedido) d.aviso?.(`[cadencia] ${NOMBRES_REDES_VIDEO[c.red]} ${c.hora}: ${nombre(cedido)} no tenía pieza aprobada; el cupo lo toma ${nombre(botId)}.`);
        const enviada = clonar(pieza);
        let fin: { cupo: RegistroCupo; estado: PiezaEnEspera["estado"]; motivo?: string };
        try {
          const r = await d.enviar(clonar(enviada), c.red);
          fin = { cupo: { estado: "enviado", at: new Date().toISOString(), piezaId: enviada.id, titulo: enviada.titulo, resultado: r, ...(enlaceDe(r) ? { enlace: enlaceDe(r) } : {}), ...quien }, estado: "enviada" };
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          fin = { cupo: { estado: "fallido", at: new Date().toISOString(), piezaId: enviada.id, titulo: enviada.titulo, motivo: m, ...quien }, estado: "fallida", motivo: m };
          d.aviso?.(`[cadencia] ${nombre(botId)} · ${NOMBRES_REDES_VIDEO[c.red]} ${c.hora}: ${m}`);
        }
        // el envío pudo tardar: se parte de lo que hay en disco (otra ventana pudo aprobar o descartar otras piezas) y se anota solo lo propio
        await this.refrescar();
        this.e.cupos[c.clave] = fin.cupo;
        const enDisco = this.e.espera.find(p => p.id === enviada.id);
        if (enDisco) { enDisco.estado = fin.estado; if (fin.motivo) enDisco.motivo = fin.motivo; }
        await this.guardar();
      }
      for (const b of activos) {
        if (b.conHorario || !d.producir || !b.cadencia) continue;
        // la cola solo produce un bot con marca activa, cuenta de esa marca en el canal con cupos y plantilla que publica de verdad en él.
        // Un bot manual, sin marca o con la plantilla sin tarjeta de ese canal NUNCA se produce solo, tenga la cadencia que tenga.
        const noProducir = motivoNoProducir(b);
        for (const p of horasDeProduccion(b.cadencia, hoy, zona)) {
          const clave = `${b.id}|${p.clave}`, fin = p.inicio + (b.cadencia.toleranciaMin ?? 90) * 60_000;
          if (this.e.producciones[clave] || ahora < p.inicio || ahora > fin) continue;
          if (!await this.io.reclamar(clave)) continue;
          const plan = noProducir ? { producir: false, motivo: `No se produce: ${noProducir}.` } : planProduccion(b.cadencia, this.enEspera(b.id));
          this.e.producciones[clave] = { at: new Date(ahora).toISOString(), estado: plan.producir ? "lanzada" : "omitida", ...(plan.motivo ? { motivo: plan.motivo } : {}) };
          await this.guardar();
          if (plan.producir) lanzar.push(b.id);
          else d.aviso?.(`[cadencia] ${b.name}: no produce: ${plan.motivo}`);
        }
      }
    }
    return lanzar;
  }
  /** ¿Frena la producción de este bot? Devuelve el motivo si sus piezas en espera ya llenan el tope. Quién decide si TODO lo que produce va a la cola es FlowRunner.frenoCadencia. */
  frenaProduccion(b: { id: string; cadencia?: CadenciaBot }): string | undefined {
    const tope = topeEnEspera(b.cadencia), n = this.enEspera(b.id);
    return b.cadencia && n >= tope ? `Ya hay ${n} piezas esperando su cupo (tope ${tope}): no produce hasta que salgan o las descartes.` : undefined;
  }
}
const enlaceDe = (r: string): string | undefined => r.match(/https?:\/\/\S+/)?.[0];
