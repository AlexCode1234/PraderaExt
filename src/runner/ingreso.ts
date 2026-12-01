import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as os from "node:os";
import { randomBytes } from "node:crypto";
import type { IngresoVista } from "../types";

/**
 * «Iniciar sesión» sin terminal (0.21): Pradera lanza el CLI oculto, le saca SOLO la dirección de autorización (y, en Codex, el código de un solo uso que el propio
 * programa imprime para mostrarlo), le pide a la persona que pulse «Abrir» y espera a que el programa termine. Este módulo no usa la API del IDE: quien lo
 * llama le pasa cómo abrir el navegador y cómo copiar al portapapeles (src/runner/llm.ts).
 *
 * Reglas que cumple:
 *  - Nunca pide, lee, guarda ni muestra usuario, contraseña, tokens ni archivos de credenciales.
 *  - De la salida del CLI solo se extraen dirección y código con expresiones acotadas. El resto de la salida se descarta: no va al canal de salida ni al webview.
 *  - La dirección tiene que ser https y de un sitio de la lista (host exacto o subdominio); si no, no se abre.
 *  - Sin shell para armar la línea de comando: los argumentos son una lista fija. En Windows se reutiliza `shell: true` solo porque los CLI son `.cmd` (como `runCli`).
 */

/** Los sitios a los que cada CLI puede mandar a autorizar. */
export const HOSTS_AUTH: Record<"claude" | "codex", string[]> = {
  claude: ["claude.ai", "claude.com", "console.anthropic.com"],
  codex: ["auth.openai.com"],
};

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;
const sinAnsi = (t: string) => String(t ?? "").replace(ANSI, "");

/** ¿El host es uno de los permitidos, exacto o subdominio? (`claude.ai.evil.com` y `evilclaude.ai` NO lo son.) */
export function hostPermitido(host: string, permitidos: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return !!h && permitidos.some(p => { const q = p.toLowerCase(); return h === q || h.endsWith("." + q); });
}

const CANDIDATA = /https?:\/\/[^\s"'<>`\\^{}|]+/gi;
function candidatas(texto: string): string[] {
  return [...sinAnsi(texto).slice(0, 200_000).matchAll(CANDIDATA)].map(m => m[0].replace(/[.,;:!?)\]]+$/, "")).filter(c => c.length <= 4096);
}
/** ¿La salida menciona alguna dirección web (sea o no permitida)? Sirve solo para decir el motivo correcto si no hubo ninguna válida. */
export const hayDirecciones = (texto: string) => candidatas(texto).length > 0;

/**
 * La primera dirección de autorización VÁLIDA que haya en un texto: https, sin usuario ni contraseña, puerto estándar y host exacto o subdominio de uno permitido.
 * Rechaza `http:`, `javascript:`, hosts parecidos (`claude.ai.evil.com`, `claude.ai@evil.com`) y todo lo que no sea una dirección. Devuelve la dirección normalizada.
 */
export function extraerUrlAuth(texto: string, hostsPermitidos: readonly string[]): string | undefined {
  for (const cand of candidatas(texto)) {
    let u: URL;
    try { u = new URL(cand); } catch { continue; }
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) continue;
    if (!hostPermitido(u.hostname, hostsPermitidos)) continue;
    return u.href;
  }
  return undefined;
}

/** El código de un solo uso que imprime `codex login --device-auth` (por ejemplo ABCD-12345): letras mayúsculas y dígitos con un guion. */
export function extraerCodigoDispositivo(texto: string): string | undefined {
  return /(?<![A-Za-z0-9-])([A-Z0-9]{4,6}-[A-Z0-9]{4,6})(?![A-Za-z0-9-])/.exec(sinAnsi(texto).slice(0, 200_000))?.[1];
}

/** ¿La salida le pide a la persona que pegue un código? (Claude lo hace cuando el navegador no puede avisarle al programa.) */
export const pideCodigoPegado = (texto: string) => /paste[^\n]{0,60}code|enter[^\n]{0,20}code|pega[^\n]{0,60}c[oó]digo/i.test(sinAnsi(texto));

/** El código que la persona pega: solo caracteres de un código de autorización (letras, dígitos y `_ - # . ~ % + = /`). */
export const codigoPegadoValido = (t: string) => /^[A-Za-z0-9_\-#.~%+=/]{1,512}$/.test(t);

/**
 * El guion que se pone en la variable BROWSER: NO abre nada; solo escribe su PRIMER argumento (la dirección de autorización) en `archivoDestino`.
 * Windows → `.cmd` (con expansión retardada para que `&` y `|` de la dirección no se interpreten); macOS/Linux → `sh`.
 * Lanza un error si la ruta del archivo trae caracteres que no se pueden escribir de forma segura en el guion (el llamador usa su carpeta temporal propia).
 */
export function guionNavegador(plataforma: string, archivoDestino: string): { extension: ".cmd" | ".sh"; contenido: string; ejecutable: boolean } {
  // eslint-disable-next-line no-control-regex
  if (!archivoDestino || /[\x00-\x1f]/.test(archivoDestino)) throw new Error("ruta de destino no válida");
  if (plataforma === "win32") {
    if (/["!^]/.test(archivoDestino)) throw new Error("la ruta del guion tiene caracteres que no se pueden usar");
    const dest = archivoDestino.replace(/%/g, "%%");
    return { extension: ".cmd", ejecutable: false, contenido: ["@echo off", "setlocal DisableDelayedExpansion", 'set "U=%~1"', "setlocal EnableDelayedExpansion", `> "${dest}" echo(!U!`, "exit /b 0", ""].join("\r\n") };
  }
  const dest = "'" + archivoDestino.replace(/'/g, `'\\''`) + "'";
  return { extension: ".sh", ejecutable: true, contenido: `#!/bin/sh\nprintf '%s\\n' "$1" > ${dest}\nexit 0\n` };
}

export interface DepsIngreso {
  id: string;
  cli: "claude" | "codex";
  bin: string;
  /** Solo para las líneas del canal de salida. */
  nombre: string;
  /** El entorno de la conexión (envParaCli). El motor le agrega BROWSER si es Claude. */
  env: NodeJS.ProcessEnv;
  /** Claude: pasar `--claudeai` (si esta versión lo tiene; sin él es lo mismo, porque es el valor por defecto). */
  claudeai?: boolean;
  emitir: (v: IngresoVista) => void;
  log: (linea: string) => void;
  abrirExterno: (url: string) => unknown | Promise<unknown>;
  copiar: (texto: string) => unknown | Promise<unknown>;
  /** Se llama cuando el programa termina bien, antes de decir «Sesión iniciada»: confirma que la sesión quedó (sin gastar cupo). */
  verificarFinal?: () => Promise<{ ok: boolean; motivo?: string }>;
  hosts?: readonly string[];
  /** Cuánto se espera la dirección (y el código de Codex). 25 s. */
  esperaUrlMs?: number;
  /** Tope total del ingreso. 10 minutos. */
  topeMs?: number;
  sondeoMs?: number;
  tmpDir?: string;
}

const win = () => process.platform === "win32";

/** Un ingreso (uno por intento). `iniciar()` devuelve la vista final: ok · error · cancelado. */
export class IngresoCli {
  vista: IngresoVista;
  /** La carpeta temporal del intento (solo para las pruebas). */
  dirTemporal?: string;
  private child?: ChildProcess;
  private url?: string;
  private codigo?: string;
  private buf = "";
  private vistoUrlAjena = false;
  private pidioPegar = false;
  private pegado = false;
  private terminado = false;
  private timers: NodeJS.Timeout[] = [];
  private fin!: (v: IngresoVista) => void;
  private archivo?: string;

  constructor(private d: DepsIngreso) { this.vista = { id: d.id, fase: "preparando" }; }

  get activo() { return !this.terminado; }
  private get hosts() { return this.d.hosts ?? HOSTS_AUTH[this.d.cli]; }
  private emitir(p: Partial<IngresoVista> & { fase: IngresoVista["fase"] }) { this.vista = { id: this.d.id, ...p }; this.d.emitir(this.vista); }
  private log(s: string) { this.d.log(`[inicio de sesión · ${this.d.nombre}] ${s}`); }

  iniciar(): Promise<IngresoVista> {
    return new Promise<IngresoVista>(resolve => {
      this.fin = resolve;
      this.emitir({ fase: "preparando" });
      this.log("preparando.");
      void this.arrancar();
    });
  }

  private async arrancar() {
    const d = this.d, env: NodeJS.ProcessEnv = { ...d.env };
    try {
      if (d.cli === "claude") {
        // BROWSER = un guion propio, en una carpeta nueva y de nombre aleatorio, que no abre nada: solo anota la dirección que el CLI quiso abrir
        this.dirTemporal = await fs.mkdtemp(path.join(d.tmpDir ?? os.tmpdir(), "pradera-nav-"));
        this.archivo = path.join(this.dirTemporal, randomBytes(8).toString("hex") + ".url");
        const g = guionNavegador(process.platform, this.archivo);
        const guion = path.join(this.dirTemporal, randomBytes(8).toString("hex") + g.extension);
        await fs.writeFile(guion, g.contenido, { mode: g.ejecutable ? 0o700 : 0o600 });
        if (g.ejecutable) await fs.chmod(guion, 0o700);
        for (const k of Object.keys(env)) if (k.toUpperCase() === "BROWSER") delete env[k];
        env.BROWSER = guion;
      }
    } catch (e) { return void this.fallar(`No pude preparar el inicio de sesión (${motivoCorto(e)}).`); }
    if (this.terminado) return;

    const args = d.cli === "claude" ? ["auth", "login", ...(d.claudeai ? ["--claudeai"] : [])] : ["login", "--device-auth"];
    let child: ChildProcess;
    try {
      child = spawn(win() && /\s/.test(d.bin) ? `"${d.bin}"` : d.bin, args, { shell: win(), env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    } catch { return void this.fallar("No pude iniciar el programa."); }
    this.child = child;
    child.stdin?.on("error", () => { /* el programa cerró antes de leer */ });
    const dato = (x: Buffer | string) => { this.buf = (this.buf + String(x)).slice(-32_768); this.revisar(); };
    child.stdout?.on("data", dato); child.stderr?.on("data", dato);
    child.on("error", () => void this.fallar("No pude iniciar el programa: ¿está instalado?"));
    child.on("close", code => void this.alCerrar(code));

    this.timers.push(setTimeout(() => {
      if (this.listo()) return;
      void this.fallar(this.url ? "El programa no entregó el código para autorizar a tiempo." : this.vistoUrlAjena ? "El programa propuso una dirección de un sitio que no reconozco: no la abrí." : "El programa no entregó una dirección para autorizar a tiempo.");
    }, d.esperaUrlMs ?? 25_000));
    const tope = d.topeMs ?? 600_000;
    this.timers.push(setTimeout(() => void this.fallar(tope >= 60_000 ? `Pasaron ${Math.round(tope / 60_000)} minutos sin terminar el inicio de sesión.` : "Se acabó el tiempo máximo del inicio de sesión."), tope));
    if (d.cli === "claude") this.timers.push(setInterval(() => void this.leerArchivo(), d.sondeoMs ?? 150));
  }

  private async leerArchivo() {
    if (!this.archivo || this.url || this.terminado) return;
    let t: string;
    try { const h = await fs.open(this.archivo, "r"); try { const b = Buffer.alloc(8192); const { bytesRead } = await h.read(b, 0, 8192, 0); t = b.subarray(0, bytesRead).toString("utf8"); } finally { await h.close(); } } catch { return; }
    if (!t.trim()) return;
    this.mirar(t);
  }
  private listo() { return !!this.url && (this.d.cli !== "codex" || !!this.codigo); }
  /** Busca en un trozo de texto la dirección (y el código): lo único que se conserva de la salida del CLI. */
  private mirar(texto: string) {
    if (this.terminado) return;
    let cambio = false;
    if (!this.url) {
      const u = extraerUrlAuth(texto, this.hosts);
      if (u) { this.url = u; cambio = true; } else if (hayDirecciones(texto)) this.vistoUrlAjena = true;
    }
    if (this.d.cli === "codex" && !this.codigo) { const c = extraerCodigoDispositivo(texto); if (c) { this.codigo = c; cambio = true; void Promise.resolve(this.d.copiar(c)).catch(() => {}); } }
    if (cambio && this.listo() && this.vista.fase === "preparando") {
      this.emitir({ fase: "abrir", host: new URL(this.url!).hostname, ...(this.codigo ? { codigo: this.codigo } : {}), ...(this.pidioPegar && !this.pegado ? { pegar: true } : {}) });
      this.log("listo para autorizar: espero que pulses «Abrir».");
    }
  }
  private revisar() {
    this.mirar(this.buf);
    if (this.d.cli === "claude" && !this.pidioPegar && !this.pegado && pideCodigoPegado(this.buf)) {          // puede llegar antes o después de la dirección: se recuerda
      this.pidioPegar = true;
      if (this.vista.fase === "abrir" || this.vista.fase === "esperando") this.emitir({ ...this.vista, pegar: true });
    }
  }

  /** La persona pulsó «Abrir»: se abre SOLO la dirección ya validada. */
  async abrir(): Promise<boolean> {
    if (!this.url || this.terminado) return false;
    try { if ((await this.d.abrirExterno(this.url)) === false) return false; } catch { return false; }   // el IDE devuelve false si no pudo abrirlo
    this.log("abrí el navegador.");
    if (this.vista.fase === "abrir") { this.emitir({ ...this.vista, fase: "esperando" }); this.log("esperando que termines en el navegador."); }
    return true;
  }
  async copiar(que: "enlace" | "codigo"): Promise<boolean> {
    const t = que === "enlace" ? this.url : this.codigo;
    if (!t || this.terminado) return false;
    try { await this.d.copiar(t); return true; } catch { return false; }
  }
  /** El código que la persona pegó: va por stdin y se olvida (no se guarda ni se registra). */
  enviarCodigo(texto: string): boolean {
    const t = String(texto ?? "").trim();
    if (this.terminado || !this.child?.stdin?.writable || !codigoPegadoValido(t)) return false;
    try { this.child.stdin.write(t + "\n"); } catch { return false; }
    this.pegado = true; this.pidioPegar = false;
    this.emitir({ ...this.vista, fase: this.vista.fase === "abrir" ? "esperando" : this.vista.fase, pegar: false });
    this.log("código enviado.");
    return true;
  }
  cancelar() { if (this.terminado) return; void this.terminar({ id: this.d.id, fase: "cancelado" }, "cancelado."); }

  private async alCerrar(code: number | null) {
    if (this.terminado) return;
    if (code === 0) {
      let r: { ok: boolean; motivo?: string } = { ok: true };
      try { r = (await this.d.verificarFinal?.()) ?? r; } catch { /* sin verificación: vale la salida del programa */ }
      if (this.terminado) return;
      return void (r.ok ? this.terminar({ id: this.d.id, fase: "ok" }, "sesión iniciada.") : this.fallar(r.motivo ?? "El programa terminó, pero no quedó una sesión iniciada."));
    }
    void this.fallar(/no se reconoce|not recognized|command not found|ENOENT/i.test(this.buf) && !this.url ? "No encontré el programa: ¿está instalado?" : `El programa terminó con error (código ${code ?? "?"}).`);
  }
  private fallar(motivo: string) { return this.terminar({ id: this.d.id, fase: "error", motivo }, `falló: ${motivo}`); }

  /** Cierra el intento una sola vez: apaga los relojes, mata el proceso (y sus hijos), borra el guion temporal y da la vista final. */
  private async terminar(v: IngresoVista, linea: string) {
    if (this.terminado) return;
    this.terminado = true;
    for (const t of this.timers) { clearTimeout(t); clearInterval(t); }
    this.timers = [];
    this.buf = ""; this.url = undefined; this.codigo = undefined;      // nada de la salida queda en memoria
    await this.matar();
    if (this.dirTemporal) await fs.rm(this.dirTemporal, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }).catch(() => {});
    this.log(linea);
    this.vista = v; this.d.emitir(v); this.fin(v);
  }
  private matar(): Promise<void> {
    const c = this.child;
    if (!c || c.exitCode !== null || c.signalCode !== null || !c.pid) return Promise.resolve();
    return new Promise<void>(resolve => {
      const t = setTimeout(resolve, 3000);
      c.once("close", () => { clearTimeout(t); resolve(); });
      try {
        if (win()) spawn("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => c.kill());   // mata el árbol: el CLI cuelga de un cmd.exe
        else c.kill("SIGKILL");
      } catch { c.kill(); }
    });
  }
}
const motivoCorto = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/\s+/g, " ").slice(0, 100);

/** Mata un proceso y todo su árbol (en Windows el CLI cuelga de un cmd.exe). La usan los procesos vivos (src/runner/cliVivo.ts). No espera más de 3 s. */
export function matarArbolPid(pid: number | undefined): Promise<void> {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return Promise.resolve();
  return new Promise<void>(resolve => {
    const t = setTimeout(resolve, 3000);
    const fin = () => { clearTimeout(t); resolve(); };
    try {
      if (win()) spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => { try { process.kill(pid); } catch { /* ya no existe */ } fin(); }).on("close", fin);
      else { try { process.kill(-pid, "SIGKILL"); } catch { try { process.kill(pid, "SIGKILL"); } catch { /* ya no existe */ } } fin(); }
    } catch { fin(); }
  });
}
