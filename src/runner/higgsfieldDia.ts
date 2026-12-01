/**
 * Tope DIARIO de gasto de Higgsfield, por cuenta y por fecha (2026-11-28). Persistido en disco (escritura atómica: temporal + rename) para que cerrar el IDE
 * o abrir otra corrida no devuelva el cupo. La reserva es SÍNCRONA (lee de memoria, suma y guarda sin ningún await): dos clips pedidos a la vez no pueden pasarse del tope.
 * Si el archivo existe pero no se puede leer, falla CERRADO: no se llama a la API (nunca se regala un día nuevo por un archivo corrupto).
 */
import * as fs from "node:fs";
import * as path from "node:path";

interface Dia { fecha: string; usd: number; clips: number }
/** Créditos para el texto: sin ceros de más y con coma. */
const cr = (n: number): string => String(Math.round(n * 100) / 100).replace(".", ",");
export const fechaLocal = (d: Date = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export class GastoDiario {
  private cuentas: Record<string, Dia> = {}; private cargado = false; private ilegible = false;
  /** `creditos` = el contador de la herramienta de terminal (cuenta en créditos y con su propio archivo y mensajes); por defecto el de la API en USD. */
  constructor(private dir: string, private hoy: () => string = () => fechaLocal(), private file = path.join(dir, "higgsfield-gasto.json"), private creditos = false) {}
  private cargar(): void {
    if (this.cargado) return; this.cargado = true;
    let crudo: string;
    try { crudo = fs.readFileSync(this.file, "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") this.ilegible = true; return; }
    try {
      const j = JSON.parse(crudo) as Record<string, Dia>;
      if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("forma");
      for (const [k, v] of Object.entries(j)) { if (v && typeof v.fecha === "string" && Number.isFinite(v.usd) && Number.isFinite(v.clips)) this.cuentas[k] = { fecha: v.fecha, usd: v.usd, clips: v.clips }; else throw new Error("forma"); }
    } catch { this.cuentas = {}; this.ilegible = true; }
  }
  private guardar(): void {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    try { fs.writeFileSync(tmp, JSON.stringify(this.cuentas)); fs.renameSync(tmp, this.file); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* nada */ } throw e; }
  }
  private dia(cuenta: string): Dia { const f = this.hoy(), d = this.cuentas[cuenta]; return d && d.fecha === f ? d : (this.cuentas[cuenta] = { fecha: f, usd: 0, clips: 0 }); }
  /** Gastado hoy por esa cuenta (USD estimados). */
  gastadoHoy(cuenta: string): number { this.cargar(); const d = this.cuentas[cuenta]; return d && d.fecha === this.hoy() ? d.usd : 0; }
  /** `undefined` = reservado (ya quedó sumado y guardado). Si no, el motivo. SIN await. */
  reservar(cuenta: string, usd: number, maxUsdDia: number): string | undefined {
    this.cargar();
    if (this.ilegible) return "No pude leer el contador de gasto diario de Higgsfield (archivo dañado): por seguridad no se llamó a la API. Revisa higgsfield-gasto.json.";
    const d = this.dia(cuenta);
    if (d.usd + usd > maxUsdDia + 1e-9) return this.creditos ? `costaba ${cr(usd)} créditos y hoy ya se gastaron ${cr(d.usd)} de ${cr(maxUsdDia)} del tope diario. Súbelo en «pradera.higgsfield.creditosPorDia» o espera a mañana` : `Tope diario de Higgsfield alcanzado (US$ ${d.usd.toFixed(2)} gastados hoy + US$ ${usd.toFixed(2)} de este clip superan US$ ${maxUsdDia.toFixed(2)}): no se llamó a la API. Súbelo en «pradera.higgsfield.maxUsdDia» o espera a mañana.`;
    d.usd = Math.round((d.usd + usd) * 10000) / 10000; d.clips += 1;
    try { this.guardar(); } catch { d.usd = Math.round((d.usd - usd) * 10000) / 10000; d.clips -= 1; return "No pude guardar el contador de gasto diario de Higgsfield: por seguridad no se llamó a la API."; }
    return undefined;
  }
  /** Corrige una reserva ya hecha al costo real (+ sube, − baja) sin contar otro clip. Síncrono. `undefined` = hecho; si subir pasa el tope devuelve el motivo y no cambia nada. */
  ajustar(cuenta: string, delta: number, maxUsdDia: number): string | undefined {
    this.cargar(); const d = this.dia(cuenta), antes = d.usd, nuevo = Math.max(0, Math.round((d.usd + delta) * 10000) / 10000);
    if (delta > 0 && nuevo > maxUsdDia + 1e-9) return `costaba ${cr(delta)} créditos más de lo reservado y hoy ya se gastaron ${cr(antes)} de ${cr(maxUsdDia)} del tope diario. Súbelo en «pradera.higgsfield.creditosPorDia» o espera a mañana`;
    d.usd = nuevo;
    try { this.guardar(); } catch { if (delta > 0) { d.usd = antes; return "No pude guardar el contador de gasto diario de Higgsfield: por seguridad no se generó."; } }
    return undefined;
  }
  /** Devuelve una reserva (la creación falló sin cobro). */
  devolver(cuenta: string, usd: number): void {
    this.cargar(); const d = this.cuentas[cuenta]; if (!d || d.fecha !== this.hoy()) return;
    d.usd = Math.max(0, Math.round((d.usd - usd) * 10000) / 10000); d.clips = Math.max(0, d.clips - 1);
    try { this.guardar(); } catch { /* el contador en memoria ya bajó; el archivo queda del lado seguro (más alto) */ }
  }
}
