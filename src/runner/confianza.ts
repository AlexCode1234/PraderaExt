import * as fs from "node:fs/promises";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { renameSeguro } from "../fsSeguro";
import { activarAuto, anotarAuditoria, aplicarEvento, autoDe, confianzaVacia, decisionAuto, desactivarAuto, normalizarConfianza, type DictamenParaAuto, type EstadoConfianza, type EventoAuditoria, type EventoRacha } from "../confianza";
import type { RedVideo } from "../publicaciones";

/**
 * Racha y modo automático por bot y canal (src/confianza.ts), persistidos en `<publicaciones>/confianza-publicacion.json` con escritura atómica.
 * Cada operación que escribe parte de lo que hay en disco (otra ventana de VS Code pudo aprobar o desactivar) y se serializa en esta ventana.
 * Sin vscode: lo prueban los unitarios con una carpeta temporal.
 */
export interface ArchivoConfianza { leer(): Promise<EstadoConfianza>; guardar(e: EstadoConfianza): Promise<void> }
export function archivoConfianza(dir: string): ArchivoConfianza {
  const file = path.join(dir, "confianza-publicacion.json");
  return {
    async leer() {
      try { return normalizarConfianza(JSON.parse(await fs.readFile(file, "utf8"))); }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return confianzaVacia(); throw new Error("No pude leer la racha de confianza de los bots."); }
    },
    async guardar(e) {
      await fs.mkdir(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(e));
      try { await renameSeguro(tmp, file); } catch (err) { await fs.rm(tmp, { force: true }); throw err; }
    },
  };
}

export class ConfianzaPublicacion {
  private e: EstadoConfianza = confianzaVacia();
  private serial: Promise<unknown> = Promise.resolve();
  constructor(private io: ArchivoConfianza, private cambio: () => void = () => {}, private reloj: () => Date = () => new Date()) {}
  private exclusivo<T>(f: () => Promise<T>): Promise<T> { const job = this.serial.then(async () => { this.e = await this.io.leer().catch(() => this.e); return f(); }); this.serial = job.catch(() => undefined); return job; }
  private async guardar(s: EstadoConfianza) { this.e = s; await this.io.guardar(s); this.cambio(); }
  get estado(): EstadoConfianza { return JSON.parse(JSON.stringify(this.e)); }
  async cargar() { this.e = await this.io.leer(); }
  /** Aprobó, rechazó, devolvió, editó o aceptó con observaciones: actualiza la racha de esos canales. */
  registrar(botId: string, redes: readonly RedVideo[], ev: EventoRacha, pieza?: string): Promise<void> {
    if (!redes.length) return Promise.resolve();
    return this.exclusivo(() => this.guardar(aplicarEvento(this.e, botId, redes, ev, this.reloj().toISOString(), pieza)));
  }
  activar(botId: string, redes: readonly RedVideo[], por: string) {
    return this.exclusivo(async () => { const r = activarAuto(this.e, botId, redes, por, this.reloj().toISOString()); if (r.activadas.length) await this.guardar(r.estado); return { activadas: r.activadas, rechazadas: r.rechazadas }; });
  }
  desactivar(botId: string, red: RedVideo, por: string, motivo?: string) {
    return this.exclusivo(() => this.guardar(desactivarAuto(this.e, botId, red, por, this.reloj().toISOString(), motivo)));
  }
  auditar(ev: Omit<EventoAuditoria, "at">) { return this.exclusivo(() => this.guardar(anotarAuditoria(this.e, { ...ev, at: this.reloj().toISOString() }))); }
  /** La puerta, releyendo el disco (otra ventana pudo volver el canal a «con mi aprobación»): el motor la consulta en el momento de publicar. */
  decision(botId: string, red: RedVideo, d: DictamenParaAuto | undefined) { return this.exclusivo(async () => { const auto = autoDe(this.e, botId, red); return { auto, ...decisionAuto(auto, d) }; }); }
}
