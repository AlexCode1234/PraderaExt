/**
 * Ejecutor de las tarjetas «Código» y «Ejecutar programa». Siempre en un PROCESO APARTE (nunca dentro del host de la extensión):
 *  - js / ts: el propio binario del IDE como Node (process.execPath + ELECTRON_RUN_AS_NODE=1) con el modelo de permisos de Node
 *    (--permission): sin acceso a archivos fuera de la carpeta de trabajo declarada, sin subprocesos ni hilos. NO corta la red y NO es
 *    un límite de seguridad (la propia documentación de Node lo dice): es contención de errores. Al primer uso se SONDEA que la bandera
 *    exista y se haga cumplir; si el ejecutable del IDE no sirve se prueba `node` del PATH; si nada sirve, error claro (nunca corre sin permisos).
 *  - python / powershell / bash / cmd: el intérprete que la persona YA tiene instalado (se detecta en PATH; nunca se instala nada).
 *    Corren con todos los permisos de su usuario.
 *  - «Ejecutar programa»: ejecutable + argumentos separados, sin shell.
 * Común: entorno mínimo (no se hereda process.env), solo las variables declaradas; el código va en un archivo temporal de la carpeta de
 * almacenamiento (borrado al terminar, también si falla); tiempo máximo con muerte de TODO el árbol de procesos; salida acotada; a lo más 4
 * procesos de código a la vez; los valores secretos se tapan en la salida, el registro y los errores.
 * Sin dependencias de VS Code: se prueba solo.
 */
import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { maskSecrets, maskDeep, isNodeLang, DEFAULT_TIMEOUT_S, MAX_TIMEOUT_S } from "./codeHash";
import type { CodeLang, CodeInterpreterInfo } from "../types";

export { DEFAULT_TIMEOUT_S, MAX_TIMEOUT_S };
export const MAX_PROCS = 4;                    // procesos de código vivos a la vez en toda la extensión
export const MAX_LOG = 1_000_000;              // stdout+stderr que se guardan por proceso (la cola)
export const MAX_RESULT = 8_000_000;           // resultado JSON
export const MAX_INPUT = 16_000_000;           // datos del flujo que se le pasan
const KILL_GRACE_MS = 5000;
const HARD_OUTPUT = 256_000_000;               // si imprime más que esto, se corta el proceso (bucle de prints)

/** Cuántos procesos hay vivos ahora y el máximo visto (para las pruebas del tope de concurrencia). */
export const codeStats = { live: 0, peak: 0, spawned: 0 };

export class CodeError extends Error {
  constructor(message: string, readonly log = "") { super(message); this.name = "CodeError"; }
}
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const win = process.platform === "win32";

// ---------------------------------------------------------------- semáforo
let slotsFree = MAX_PROCS;
const waiting: Array<() => void> = [];
async function acquire() { if (slotsFree > 0) { slotsFree--; return; } await new Promise<void>(r => waiting.push(r)); }
function release() { const n = waiting.shift(); if (n) n(); else slotsFree++; }

// ---------------------------------------------------------------- entorno mínimo
const KEEP_ENV = ["PATH", "PATHEXT", "SystemRoot", "SystemDrive", "windir", "COMSPEC", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA",
  "ProgramData", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "LANG", "LC_ALL", "TZ", "USERNAME", "USER", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS", "OS"];
/** El entorno con que arranca el proceso: lo imprescindible del sistema + lo que la tarjeta declaró. Jamás `...process.env`. */
export function minimalEnv(extra: Record<string, string> = {}, declared: Record<string, string> = {}): Record<string, string> {
  const out = new Map<string, [string, string]>();       // en Windows los nombres no distinguen mayúsculas
  const put = (k: string, v: string) => out.set(win ? k.toUpperCase() : k, [k, v]);
  for (const k of KEEP_ENV) { const v = process.env[k]; if (v !== undefined) put(k, v); }
  for (const [k, v] of Object.entries(extra)) put(k, v);
  for (const [k, v] of Object.entries(declared)) put(k, v);
  return Object.fromEntries([...out.values()]);
}

// ---------------------------------------------------------------- buscar ejecutables en PATH
/** Todas las coincidencias de `name` en PATH (con PATHEXT en Windows), en orden. */
export function whichAll(name: string): string[] {
  const dirs = (process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter(Boolean);
  const exts = win && !path.extname(name) ? (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean) : [""];
  const hits: string[] = [];
  for (const d of dirs) for (const e of exts) {
    const p = path.join(d.replace(/^"|"$/g, ""), name + e);
    try { if (fs.statSync(p).isFile() && !hits.includes(p)) hits.push(p); } catch { /* no está */ }
  }
  return hits;
}

// ---------------------------------------------------------------- lanzar un proceso con tope de tiempo y de salida
export interface SpawnOpts { cmd: string; args: string[]; cwd: string; env: Record<string, string>; timeoutMs: number; maxOutput: number; verbatim?: boolean; onChunk?: (stream: "out" | "err", text: string) => void }
export interface SpawnOut { code: number | null; signal: string | null; stdout: string; stderr: string; log: string; truncated: boolean; timedOut: boolean; ms: number; spawnError?: NodeJS.ErrnoException }

/** Mata el proceso y TODO lo que lanzó: taskkill /T en Windows, el grupo de procesos en Unix. */
export function killTree(child: ChildProcess) {
  const pid = child.pid; if (!pid) return;
  if (win) {
    try { const k = spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); k.on("error", () => { try { child.kill("SIGKILL"); } catch { /* ya no está */ } }); }
    catch { try { child.kill("SIGKILL"); } catch { /* ya no está */ } }
  } else { try { process.kill(-pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* ya no está */ } } }
}
const tail = (s: string, max: number) => (s.length > max ? s.slice(s.length - max) : s);

export function spawnLimited(o: SpawnOpts): Promise<SpawnOut> {
  return new Promise(resolve => {
    const t0 = Date.now();
    let stdout = "", stderr = "", log = "", truncated = false, timedOut = false, bytes = 0, done = false, spawnError: NodeJS.ErrnoException | undefined;
    let child: ChildProcess;
    codeStats.spawned++;
    try {
      child = spawn(o.cmd, o.args, { cwd: o.cwd, env: o.env, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], detached: !win, windowsVerbatimArguments: !!o.verbatim });
    } catch (e) { return resolve({ code: null, signal: null, stdout, stderr, log, truncated, timedOut, ms: 0, spawnError: e as NodeJS.ErrnoException }); }
    codeStats.live++; codeStats.peak = Math.max(codeStats.peak, codeStats.live);
    let grace: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (done) return; done = true; clearTimeout(timer); clearTimeout(grace); codeStats.live--;
      resolve({ code: child.exitCode, signal: child.signalCode, stdout, stderr, log, truncated, timedOut, ms: Date.now() - t0, spawnError });
    };
    const stop = () => { killTree(child); grace = setTimeout(() => { child.stdout?.destroy(); child.stderr?.destroy(); finish(); }, KILL_GRACE_MS); };
    const timer = setTimeout(() => { timedOut = true; stop(); }, Math.max(50, o.timeoutMs));
    const feed = (kind: "out" | "err") => (raw: string) => {
      const chunk = raw.split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));       // Windows entrega CRLF: el registro usa LF
      bytes += chunk.length;
      if (kind === "out") { stdout += chunk; if (stdout.length > o.maxOutput) { stdout = tail(stdout, o.maxOutput); truncated = true; } }
      else { stderr += chunk; if (stderr.length > o.maxOutput) { stderr = tail(stderr, o.maxOutput); truncated = true; } }
      log += chunk; if (log.length > o.maxOutput) { log = tail(log, o.maxOutput); truncated = true; }
      o.onChunk?.(kind, chunk);
      if (bytes > HARD_OUTPUT && !timedOut) { timedOut = true; stop(); }
    };
    child.stdout?.setEncoding("utf8"); child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", feed("out")); child.stderr?.on("data", feed("err"));
    child.on("error", e => { spawnError = e as NodeJS.ErrnoException; finish(); });
    child.on("close", finish);
  });
}

/** Parte la salida en líneas completas (tapando secretos) y se la va dando a `onLog`; el último pedazo sin salto se entrega al cerrar. */
function lineSink(secrets: string[], onLog?: (l: string) => void, maxLines = 500) {
  const rest = { out: "", err: "" }; let n = 0;
  const emit = (l: string) => { if (!onLog) return; n++; if (n <= maxLines) onLog(maskSecrets(l, secrets)); else if (n === maxLines + 1) onLog("… (el resto de la salida no se muestra aquí)"); };
  return {
    chunk(kind: "out" | "err", text: string) { const parts = (rest[kind] + text).split(/\r?\n/); rest[kind] = parts.pop() ?? ""; for (const p of parts) emit(p); },
    flush() { for (const k of ["out", "err"] as const) { if (rest[k]) emit(rest[k]); rest[k] = ""; } },
  };
}

// ---------------------------------------------------------------- carpeta temporal de cada ejecución
let swept = false;
async function sweepStale(base: string) {
  if (swept) return; swept = true;
  try { for (const d of await fs.promises.readdir(base)) if (d.startsWith("run-")) { const p = path.join(base, d); const st = await fs.promises.stat(p).catch(() => null); if (st && Date.now() - st.mtimeMs > 3_600_000) await fs.promises.rm(p, { recursive: true, force: true }).catch(() => {}); } } catch { /* sin restos */ }
}
async function makeRunDir(storageDir: string): Promise<string> {
  const base = path.join(storageDir, "code");
  await fs.promises.mkdir(base, { recursive: true });
  void sweepStale(base);
  return fs.promises.mkdtemp(path.join(base, "run-"));
}
async function rmRunDir(dir: string) { for (let i = 0; i < 6; i++) { try { await fs.promises.rm(dir, { recursive: true, force: true }); return; } catch { await sleep(150 * (i + 1)); } } }

// ---------------------------------------------------------------- Node con permisos (js / ts)
export interface NodeRuntime { cmd: string; label: string; permFlag: string; tsFlags: string[] | null }
export interface NodeCandidate { cmd: string; label: string }
let runtimeP: Promise<NodeRuntime> | undefined;
export function resetRuntimeCache() { runtimeP = undefined; }
const PROBE_JS = `import fs from "node:fs";
try { fs.readFileSync(process.env.PRADERA_PROBE_OUT); console.log("open"); } catch (e) { console.log(e && e.code === "ERR_ACCESS_DENIED" ? "denied" : "err " + (e && e.code)); }
`;
export function defaultNodeCandidates(): NodeCandidate[] {
  const out: NodeCandidate[] = [{ cmd: process.execPath, label: "ejecutable del IDE" }];
  const node = whichAll("node")[0]; if (node && path.resolve(node).toLowerCase() !== path.resolve(process.execPath).toLowerCase()) out.push({ cmd: node, label: "node del sistema" });
  return out;
}
/**
 * Sondea (una sola vez por sesión) qué ejecutable sirve para correr JS con permisos: el primero que arranca con `--permission`
 * (o `--experimental-permission` en Node 20) Y que de verdad DENIEGA leer un archivo fuera de lo concedido. No cae en silencio a un modo sin protección.
 */
export async function probeNodeRuntime(cands: NodeCandidate[] = defaultNodeCandidates()): Promise<NodeRuntime> {
  const probeRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pradera-sondeo-"));
  const inside = path.join(probeRoot, "dentro"), outside = path.join(probeRoot, "fuera");
  await fs.promises.mkdir(inside); await fs.promises.mkdir(outside);
  const outFile = path.join(outside, "secreto.txt"); await fs.promises.writeFile(outFile, "x");
  await fs.promises.writeFile(path.join(inside, "p.mjs"), PROBE_JS);
  await fs.promises.writeFile(path.join(inside, "t.mts"), `const x: number = 1; console.log("ts-ok", x);\n`);
  const tried: string[] = [];
  try {
    for (const c of cands) {
      const env = minimalEnv({ ELECTRON_RUN_AS_NODE: "1", PRADERA_PROBE_OUT: outFile });
      for (const flag of ["--permission", "--experimental-permission"]) {
        const grant = [`--allow-fs-read=${inside}`, `--allow-fs-write=${inside}`];
        const r = await spawnLimited({ cmd: c.cmd, args: [flag, ...grant, "--no-warnings", path.join(inside, "p.mjs")], cwd: inside, env, timeoutMs: 20_000, maxOutput: 10_000 });
        if (r.spawnError || r.timedOut || r.code !== 0) { tried.push(`${c.label}: ${flag} → ${r.spawnError?.code ?? (r.timedOut ? "tardó demasiado" : "código " + r.code)}`); continue; }
        if (r.stdout.trim() !== "denied") { tried.push(`${c.label}: ${flag} no se hace cumplir (${r.stdout.trim() || "sin respuesta"})`); continue; }
        let tsFlags: string[] | null = null;
        for (const ts of [["--experimental-strip-types"], []]) {
          const t = await spawnLimited({ cmd: c.cmd, args: [flag, ...grant, ...ts, "--no-warnings", path.join(inside, "t.mts")], cwd: inside, env, timeoutMs: 20_000, maxOutput: 10_000 });
          if (!t.spawnError && !t.timedOut && t.code === 0 && t.stdout.includes("ts-ok")) { tsFlags = ts; break; }
        }
        return { cmd: c.cmd, label: c.label, permFlag: flag, tsFlags };
      }
    }
  } finally { await rmRunDir(probeRoot); }
  throw new CodeError(`No pude arrancar Node con el modelo de permisos (--permission) ni con el ejecutable del IDE ni con «node» del sistema (${tried.join(" · ") || "no encontré ninguno"}). Para JavaScript y TypeScript hace falta Node 20 o superior; instálalo desde nodejs.org o usa otro lenguaje. Pradera no corre código sin esa contención.`);
}
function nodeRuntime(): Promise<NodeRuntime> {
  if (!runtimeP) { const p = probeNodeRuntime(); runtimeP = p; p.catch(() => { if (runtimeP === p) runtimeP = undefined; }); }
  return runtimeP;
}

// ---------------------------------------------------------------- intérpretes del sistema
const CACHE_NEG_MS = 20_000;
const interpCache = new Map<string, { at: number; v: Interp | null }>();
export interface Interp { cmd: string; pre: string[]; version: string }
const clean = () => minimalEnv();
async function probeVersion(cmd: string, pre: string[], args: string[], re: RegExp): Promise<string | null> {
  const r = await spawnLimited({ cmd, args: [...pre, ...args], cwd: os.tmpdir(), env: clean(), timeoutMs: 15_000, maxOutput: 10_000 });
  if (r.spawnError || r.timedOut) return null;
  const m = re.exec(`${r.stdout}\n${r.stderr}`);
  return m ? m[1] : null;
}
async function findPython(): Promise<Interp | null> {
  const cands: Array<{ cmd: string; pre: string[] }> = [];
  for (const n of win ? ["python", "python3"] : ["python3", "python"]) for (const p of whichAll(n)) cands.push({ cmd: p, pre: [] });
  if (win) for (const p of whichAll("py")) cands.push({ cmd: p, pre: ["-3"] });
  for (const c of cands) {                                         // el «python» falso de Microsoft Store no imprime «Python 3.x»: se descarta aquí
    const v = await probeVersion(c.cmd, c.pre, ["--version"], /Python (3\.\d+(?:\.\d+)?)/);
    if (v) return { ...c, version: v };
  }
  return null;
}
async function findPowerShell(): Promise<Interp | null> {
  const cands = [...whichAll("pwsh")];
  if (win) { cands.push(...whichAll("powershell")); const sys = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"); if (fs.existsSync(sys) && !cands.includes(sys)) cands.push(sys); }
  for (const cmd of cands) {
    const v = await probeVersion(cmd, [], ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "$PSVersionTable.PSVersion.ToString()"], /(\d+\.\d+(?:\.\d+)?)/);
    if (v) return { cmd, pre: [], version: v };
  }
  return null;
}
async function findBash(): Promise<Interp | null> {
  const bad = (p: string) => win && /\\(windows\\system32|windowsapps)\\/i.test(p);   // el bash.exe de System32 es el lanzador de WSL: otras rutas, otro mundo
  const cands = whichAll("bash").filter(p => !bad(p));
  if (win) for (const g of ["C:\\Program Files\\Git\\bin\\bash.exe", "C:\\Program Files (x86)\\Git\\bin\\bash.exe"]) if (fs.existsSync(g) && !cands.includes(g)) cands.push(g);
  for (const cmd of cands) {
    const v = await probeVersion(cmd, [], ["--version"], /version (\d+\.\d+(?:\.\d+)?)/);
    if (v) return { cmd, pre: [], version: v };
  }
  return null;
}
async function findCmd(): Promise<Interp | null> { return win ? { cmd: process.env.ComSpec || path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "cmd.exe"), pre: [], version: "" } : null; }
const FINDERS: Record<string, () => Promise<Interp | null>> = { python: findPython, powershell: findPowerShell, bash: findBash, cmd: findCmd };

export const MISSING_HINT: Record<string, string> = {
  python: "No encontré Python 3 en este equipo. Instálalo desde python.org (o la Microsoft Store) y reinicia el IDE; Pradera no instala nada por su cuenta.",
  powershell: "No encontré PowerShell (ni pwsh ni powershell). Instálalo desde github.com/PowerShell/PowerShell y reinicia el IDE; Pradera no instala nada por su cuenta.",
  bash: win ? "No encontré bash. En Windows instala «Git para Windows» (trae Git Bash) o usa PowerShell o cmd; el bash.exe de System32 es el lanzador de WSL y no se usa. Pradera no instala nada por su cuenta." : "No encontré bash en el PATH. Instálalo con el gestor de paquetes de tu sistema; Pradera no instala nada por su cuenta.",
  cmd: "cmd solo existe en Windows: en este sistema usa bash o PowerShell.",
};
export async function findInterpreter(lang: string, force = false): Promise<Interp | null> {
  const hit = interpCache.get(lang);
  if (!force && hit && (hit.v || Date.now() - hit.at < CACHE_NEG_MS)) return hit.v;
  const v = await FINDERS[lang]?.() ?? null;
  interpCache.set(lang, { at: Date.now(), v });
  return v;
}
export function resetInterpreterCache() { interpCache.clear(); }
/** Qué lenguajes se pueden usar en este equipo (para el editor). Nunca instala nada. */
export async function detectInterpreters(force = false): Promise<Record<string, CodeInterpreterInfo>> {
  const out: Record<string, CodeInterpreterInfo> = {};
  try { const rt = await nodeRuntime(); out.js = { found: true, version: rt.label }; out.ts = rt.tsFlags ? { found: true, version: rt.label } : { found: false, hint: "Este Node no entiende TypeScript: usa JavaScript." }; }
  catch (e) { const hint = e instanceof Error ? e.message : String(e); out.js = { found: false, hint }; out.ts = { found: false, hint }; }
  await Promise.all(Object.keys(FINDERS).map(async l => { const i = await findInterpreter(l, force); out[l] = i ? { found: true, version: i.version || undefined } : { found: false, hint: MISSING_HINT[l] }; }));
  return out;
}

// ---------------------------------------------------------------- ejecutar código
export interface RunCodeOpts {
  lang: CodeLang; code: string;
  /** Lo que ve el código como `input` (ya sin valores secretos). En modo each, `item` e `index` se agregan por fila. */
  input: Record<string, unknown>;
  mode?: "once" | "each"; rows?: unknown[];
  /** Variables de entorno declaradas en la tarjeta (ya resueltas). */
  env?: Record<string, string>;
  /** Carpeta de trabajo ya validada; sin ella, la carpeta temporal de esta ejecución. */
  cwd?: string;
  timeoutMs: number; storageDir: string;
  secrets?: string[];
  maxOutput?: number; maxResult?: number;
  onLog?: (line: string) => void;
}
export interface RunCodeResult { result: unknown; log: string; truncated: boolean; ms: number }

const RUNNER_JS = `import fs from "node:fs";
import { pathToFileURL } from "node:url";
const send = o => { try { fs.writeFileSync(process.env.PRADERA_OUTPUT, JSON.stringify(o)); return true; } catch (e) { console.error("No pude escribir el resultado: " + (e && e.message)); return false; } };
const flush = s => new Promise(r => s.write("", r));
let code = 0;
try {
  const input = JSON.parse(fs.readFileSync(process.env.PRADERA_INPUT, "utf8"));
  const fn = (await import(pathToFileURL(process.env.PRADERA_USER).href)).default;
  let value;
  if (process.env.PRADERA_ROWS) {
    const rows = JSON.parse(fs.readFileSync(process.env.PRADERA_ROWS, "utf8")); value = [];
    for (let i = 0; i < rows.length; i++) {
      let r; try { r = await fn({ ...input, item: rows[i], index: i }); } catch (e) { throw new Error("fila " + (i + 1) + ": " + ((e && e.message) || e)); }
      if (r !== undefined) value.push(r);
    }
  } else value = await fn(input);
  let text; try { text = JSON.stringify({ ok: true, value: value === undefined ? null : value }); } catch (e) { throw new Error("el resultado no se puede convertir a JSON: " + ((e && e.message) || e)); }
  if (text === undefined) throw new Error("el resultado no se puede convertir a JSON");
  try { fs.writeFileSync(process.env.PRADERA_OUTPUT, text); } catch (e) { throw new Error("no pude escribir el resultado: " + ((e && e.message) || e)); }
} catch (e) {
  code = 1; const st = e && e.stack ? String(e.stack).split("\\n").slice(0, 8).join("\\n") : String(e);
  send({ ok: false, error: st }); console.error(st);
}
await flush(process.stdout); await flush(process.stderr);
process.exit(code);
`;

const RUNNER_PY = `import json, os, sys, traceback, importlib.util
def _fin(codigo):
    sys.stdout.flush(); sys.stderr.flush(); sys.exit(codigo)
def _salida(obj):
    with open(os.environ["PRADERA_OUTPUT"], "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)
try:
    with open(os.environ["PRADERA_INPUT"], encoding="utf-8") as f:
        entrada = json.load(f)
    spec = importlib.util.spec_from_file_location("codigo_usuario", os.environ["PRADERA_USER"])
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if not callable(getattr(mod, "main", None)):
        raise Exception("falta definir  def main(entrada):  en el código")
    if os.environ.get("PRADERA_ROWS"):
        with open(os.environ["PRADERA_ROWS"], encoding="utf-8") as f:
            filas = json.load(f)
        valor = []
        for i, fila in enumerate(filas):
            try:
                r = mod.main({**entrada, "item": fila, "index": i})
            except Exception as e:
                raise Exception("fila %d: %s" % (i + 1, e))
            if r is not None:
                valor.append(r)
    else:
        valor = mod.main(entrada)
    try:
        _salida({"ok": True, "value": valor})
    except (TypeError, ValueError) as e:
        raise Exception("el resultado no se puede convertir a JSON: %s" % e)
except SystemExit:
    raise
except BaseException:
    tb = traceback.format_exc()
    try:
        _salida({"ok": False, "error": tb})
    except Exception:
        pass
    sys.stderr.write(tb)
    _fin(1)
_fin(0)
`;

const PS_HEAD = `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$entrada = [System.IO.File]::ReadAllText($env:PRADERA_INPUT, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$__resultado = & {
`;
const PS_TAIL = `
}
$__json = ConvertTo-Json -InputObject $__resultado -Depth 20 -Compress
[System.IO.File]::WriteAllText($env:PRADERA_OUTPUT, $__json, (New-Object System.Text.UTF8Encoding($false)))
`;

const ext: Record<string, string> = { js: "mjs", ts: "mts" };

/** Lee el archivo de resultado. `raw` = lo escribió la persona (PowerShell, bash, cmd): es el JSON del resultado tal cual, sin el sobre {ok, value} de los ejecutores de js y python. */
function parseOutput(file: string, max: number, raw = false): { ok: boolean; value?: unknown; error?: string } | undefined {
  let st: fs.Stats; try { st = fs.statSync(file); } catch { return undefined; }
  if (st.size > max) throw new CodeError(`el resultado es demasiado grande (${(st.size / 1e6).toFixed(1)} MB; el máximo son ${(max / 1e6).toFixed(0)} MB)`);
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim();
  if (!text) return undefined;
  try { const j = JSON.parse(text); return raw ? { ok: true, value: j } : j; } catch { return { ok: false, error: "el resultado no es JSON válido" }; }
}
const asJsonOrText = (t: string): unknown => { const s = t.trim(); if (!s) return null; try { return JSON.parse(s); } catch { return s; } };

export async function runCode(o: RunCodeOpts): Promise<RunCodeResult> {
  const lang = o.lang, secrets = o.secrets ?? [], maxOut = o.maxOutput ?? MAX_LOG, maxRes = o.maxResult ?? MAX_RESULT;
  const t0 = Date.now(), deadline = t0 + o.timeoutMs;
  if (!["js", "ts", "python", "powershell", "bash", "cmd"].includes(lang)) throw new CodeError(`lenguaje desconocido «${lang}»`);
  if (o.cwd) { let ok = false; try { ok = fs.statSync(o.cwd).isDirectory(); } catch { /* no existe */ } if (!ok) throw new CodeError(`la carpeta de trabajo «${o.cwd}» no existe`); }
  const sink = lineSink(secrets, o.onLog);
  // intérprete (antes de tomar un lugar y de crear carpetas: si falta, el error es inmediato y claro)
  let rt: NodeRuntime | undefined, interp: Interp | null = null;
  if (isNodeLang(lang)) { rt = await nodeRuntime(); if (lang === "ts" && !rt.tsFlags) throw new CodeError("Este Node no entiende TypeScript sin compilar; usa JavaScript."); }
  else { interp = await findInterpreter(lang); if (!interp) throw new CodeError(MISSING_HINT[lang] ?? `no hay intérprete para ${lang}`); }

  await acquire();
  const dir = await makeRunDir(o.storageDir);
  let log = "", truncated = false;
  try {
    if (dir.includes(",")) throw new CodeError("la carpeta de almacenamiento de la extensión tiene una coma en su ruta y el modelo de permisos de Node no la admite");
    const cwd = o.cwd ?? dir;
    const file = (n: string) => path.join(dir, n);
    const inputFile = file("entrada.json"), outputFile = file("salida.json"), rowsFile = file("filas.json");
    const writeInput = (extra: Record<string, unknown> = {}) => {
      const text = JSON.stringify({ ...o.input, ...extra });
      if (text.length > MAX_INPUT) throw new CodeError(`los datos que recibe el código pesan ${(text.length / 1e6).toFixed(1)} MB; el máximo son ${(MAX_INPUT / 1e6).toFixed(0)} MB`);
      fs.writeFileSync(inputFile, text, { mode: 0o600 });
    };
    const each = o.mode === "each";
    const rows = each ? (o.rows ?? []) : [];
    const posix = (p: string) => (lang === "bash" && win ? p.replace(/\\/g, "/") : p);
    const baseEnv: Record<string, string> = { PRADERA_INPUT: posix(inputFile), PRADERA_OUTPUT: posix(outputFile) };
    const run = async (cmd: string, args: string[], extraEnv: Record<string, string>, verbatim = false) => {
      const left = deadline - Date.now();
      if (left <= 0) throw new CodeError(`tardó más de ${Math.round(o.timeoutMs / 1000)} s y se detuvo`, log);
      const r = await spawnLimited({ cmd, args, cwd, env: minimalEnv({ ...baseEnv, ...extraEnv }, o.env ?? {}), timeoutMs: left, maxOutput: maxOut, verbatim, onChunk: (k, t) => sink.chunk(k, t) });
      sink.flush();
      log += (log && r.log ? "\n" : "") + r.log; if (log.length > maxOut) { log = tail(log, maxOut); truncated = true; } truncated = truncated || r.truncated;
      if (r.timedOut) throw new CodeError(`tardó más de ${Math.round(o.timeoutMs / 1000)} s y se detuvo (se cerraron el proceso y todo lo que lanzó)`, maskSecrets(log, secrets));
      if (r.spawnError) throw new CodeError(`no pude arrancar «${path.basename(cmd)}»: ${r.spawnError.code === "ENOENT" ? "no existe" : r.spawnError.message}`, maskSecrets(log, secrets));
      return r;
    };
    const fail = (what: string, r: SpawnOut, parsed?: { error?: string }): never => {
      const msg = parsed?.error ? maskSecrets(parsed.error, secrets).split("\n").filter(l => l.trim()).slice(0, 8).join("\n") : `${what} (código ${r.code ?? r.signal})${r.stderr.trim() ? ": " + maskSecrets(tail(r.stderr.trim(), 600), secrets) : ""}`;
      throw new CodeError(msg, maskSecrets(log, secrets));
    };
    let result: unknown;

    if (rt) {                                              // ------------ js / ts en Node con permisos
      const userFile = file(`usuario.${ext[lang]}`), runner = file("ejecutor.mjs");
      const head = `import { createRequire as __pradera_cr } from "node:module"; const require = __pradera_cr(import.meta.url); export default async function (input${lang === "ts" ? ": any" : ""}) {`;
      fs.writeFileSync(userFile, `${head}${o.code}\n}\n`, { mode: 0o600 }); fs.writeFileSync(runner, RUNNER_JS, { mode: 0o600 });
      writeInput(each ? {} : { ...(o.rows ? { items: o.rows } : {}) });
      if (each) fs.writeFileSync(rowsFile, JSON.stringify(rows), { mode: 0o600 });
      const grant = [...new Set([dir, cwd])];
      const args = [rt.permFlag, ...(lang === "ts" ? rt.tsFlags ?? [] : []), "--no-warnings", "--max-old-space-size=512", ...grant.map(g => `--allow-fs-read=${g}`), ...grant.map(g => `--allow-fs-write=${g}`), runner];
      const r = await run(rt.cmd, args, { ELECTRON_RUN_AS_NODE: "1", PRADERA_USER: userFile, ...(each ? { PRADERA_ROWS: rowsFile } : {}) });
      const out = parseOutput(outputFile, maxRes);
      if (r.code !== 0 || (out && !out.ok)) fail("terminó con error", r, out);
      if (!out) throw new CodeError("el código terminó sin devolver un resultado (¿llamó a process.exit()?)", maskSecrets(log, secrets));
      result = out.value;
    } else if (lang === "python") {
      fs.writeFileSync(file("usuario.py"), o.code, { mode: 0o600 }); fs.writeFileSync(file("ejecutor.py"), RUNNER_PY, { mode: 0o600 });
      writeInput(each ? {} : { ...(o.rows ? { items: o.rows } : {}) });
      if (each) fs.writeFileSync(rowsFile, JSON.stringify(rows), { mode: 0o600 });
      const r = await run(interp!.cmd, [...interp!.pre, "-u", "-X", "utf8", "-B", file("ejecutor.py")], { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1", PYTHONDONTWRITEBYTECODE: "1", PRADERA_USER: file("usuario.py"), ...(each ? { PRADERA_ROWS: rowsFile } : {}) });
      const out = parseOutput(outputFile, maxRes);
      if (r.code !== 0 || (out && !out.ok)) fail("terminó con error", r, out);
      if (!out) throw new CodeError("el código terminó sin devolver un resultado", maskSecrets(log, secrets));
      result = out.value;
    } else {                                               // ------------ powershell / bash / cmd: un proceso por fila en modo each
      const script = file(lang === "powershell" ? "script.ps1" : lang === "bash" ? "script.sh" : "script.cmd");
      if (lang === "powershell") fs.writeFileSync(script, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(PS_HEAD + o.code + PS_TAIL, "utf8")]), { mode: 0o600 });   // con BOM: PowerShell 5.1 lo necesita para leer UTF-8
      else if (lang === "bash") fs.writeFileSync(script, o.code.replace(/\r\n/g, "\n"), { mode: 0o600 });
      else fs.writeFileSync(script, "@echo off\r\n" + o.code.replace(/\r?\n/g, "\r\n") + "\r\n", { mode: 0o600 });
      const exec = () => {
        if (lang === "powershell") return run(interp!.cmd, [...interp!.pre, "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script], {});
        if (lang === "bash") return run(interp!.cmd, [...interp!.pre, posix(script)], {});
        return run(interp!.cmd, ["/d", "/s", "/c", `"${script}"`], {}, true);
      };
      const once = async (): Promise<unknown> => {
        try { fs.rmSync(outputFile, { force: true }); } catch { /* no estaba */ }
        const r = await exec();
        const out = parseOutput(outputFile, maxRes, true);
        if (r.code !== 0 || (out && !out.ok)) fail("terminó con error", r, out);
        return out ? out.value : asJsonOrText(r.stdout);       // bash/cmd sin archivo de salida: lo que imprimió (JSON si lo es)
      };
      if (each) {
        const res: unknown[] = [];
        for (let i = 0; i < rows.length; i++) {
          writeInput({ item: rows[i], index: i });
          let v: unknown; try { v = await once(); } catch (e) { if (e instanceof CodeError) throw new CodeError(`fila ${i + 1}: ${e.message}`, e.log); throw e; }
          if (v !== undefined && v !== null) res.push(v);
        }
        result = res;
      } else { writeInput(o.rows ? { items: o.rows } : {}); result = await once(); }
    }
    return { result: maskDeep(result, secrets), log: maskSecrets(log, secrets), truncated, ms: Date.now() - t0 };
  } catch (e) {
    sink.flush();
    if (e instanceof CodeError) { const m = new CodeError(maskSecrets(e.message, secrets), e.log || maskSecrets(log, secrets)); throw m; }
    throw new CodeError(maskSecrets(e instanceof Error ? e.message : String(e), secrets), maskSecrets(log, secrets));
  } finally { await rmRunDir(dir); release(); }
}

// ---------------------------------------------------------------- ejecutar un programa (sin shell)
export interface RunProgramOpts { program: string; args: string[]; cwd?: string; env?: Record<string, string>; timeoutMs: number; secrets?: string[]; maxOutput?: number; storageDir?: string; onLog?: (line: string) => void }
export interface ProgramResult { codigo: number | null; salida: string; error: string; truncated?: boolean }

/** Resuelve el ejecutable. Un nombre sin ruta se busca en PATH; los .cmd/.bat se rechazan (necesitan un shell que reinterpreta los argumentos). */
export function resolveProgram(program: string, cwd: string): string {
  const p = program.trim();
  const hasDir = /[\\/]/.test(p) || path.isAbsolute(p);
  const found = hasDir ? path.resolve(cwd, p) : whichAll(p)[0];
  if (!found || !fs.existsSync(found)) throw new CodeError(hasDir ? `no encuentro el programa «${p}» (revisa la ruta)` : `no encuentro el programa «${p}» en este equipo (no está en el PATH). Instálalo o escribe la ruta completa.`);
  if (win && /\.(cmd|bat)$/i.test(found)) throw new CodeError(`«${path.basename(found)}» es un script de Windows (.cmd/.bat) y necesita un shell que reinterpreta los argumentos. Apunta al .exe real o usa la tarjeta «Código» con lenguaje cmd.`);
  return found;
}
export async function runProgram(o: RunProgramOpts): Promise<{ result: ProgramResult; log: string; truncated: boolean; ms: number }> {
  const secrets = o.secrets ?? [], maxOut = o.maxOutput ?? MAX_LOG, t0 = Date.now();
  if (o.cwd) { let ok = false; try { ok = fs.statSync(o.cwd).isDirectory(); } catch { /* no existe */ } if (!ok) throw new CodeError(`la carpeta de trabajo «${o.cwd}» no existe`); }
  const own = !o.cwd;
  await acquire();
  const dir = own ? await makeRunDir(o.storageDir ?? os.tmpdir()) : "";
  const sink = lineSink(secrets, o.onLog);
  try {
    const cwd = o.cwd ?? dir;
    const cmd = resolveProgram(o.program, cwd);
    const r = await spawnLimited({ cmd, args: o.args, cwd, env: minimalEnv({}, o.env ?? {}), timeoutMs: o.timeoutMs, maxOutput: maxOut, onChunk: (k, t) => sink.chunk(k, t) });
    sink.flush();
    const log = maskSecrets(r.log, secrets);
    if (r.timedOut) throw new CodeError(`tardó más de ${Math.round(o.timeoutMs / 1000)} s y se detuvo (se cerraron el proceso y todo lo que lanzó)`, log);
    if (r.spawnError) throw new CodeError(`no pude arrancar «${o.program}»: ${r.spawnError.code === "ENOENT" ? "no existe" : r.spawnError.message}`, log);
    return { result: { codigo: r.code, salida: maskSecrets(r.stdout, secrets), error: maskSecrets(r.stderr, secrets), ...(r.truncated ? { truncated: true } : {}) }, log, truncated: r.truncated, ms: Date.now() - t0 };
  } catch (e) {
    sink.flush();
    if (e instanceof CodeError) throw new CodeError(maskSecrets(e.message, secrets), e.log);
    throw new CodeError(maskSecrets(e instanceof Error ? e.message : String(e), secrets));
  } finally { if (own) await rmRunDir(dir); release(); }
}
