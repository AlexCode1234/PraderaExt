/**
 * IMAGEN LOCAL: genera una imagen en este equipo con stable-diffusion.cpp (`sd-cli`), sin nube y sin instalar nada desde Pradera.
 *  - El programa y los 3 modelos los pone la persona (ajustes `pradera.localImage.*`); aquí NO hay rutas fijas.
 *  - Se lanza como proceso hijo SIN shell (argumentos en arreglo: el prompt nunca se interpreta), con entorno mínimo, tiempo máximo y
 *    muerte de todo el árbol de procesos (se reutiliza `spawnLimited` de code.ts).
 *  - Una sola generación a la vez en toda la extensión (cola compartida con el video local, sdcola.ts): dos modelos a la vez revientan los 8 GB de VRAM.
 *  - La imagen se escribe en un temporal junto al destino y solo se renombra si es un PNG válido: nunca queda un archivo a medias.
 * No depende de VS Code: se prueba solo (con un ejecutable falso).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { randomBytes } from "node:crypto";
import { spawnLimited, minimalEnv } from "./code";
import { enqueueSd, sdStats } from "./sdcola";

export const DOCS_HINT = "Mira docs/generacion-local.md (pasos para instalarlo a mano).";
export const PRESETS: Record<string, [number, number]> = { "9:16": [720, 1280], "4:5": [864, 1088], "1:1": [1024, 1024], "16:9": [1280, 720] };
export const DIM_MIN = 256, DIM_MAX = 2048, DIM_AREA_MAX = 2048 * 2048, STEPS_MAX = 50, PROMPT_MAX = 4000;
export const DEFAULT_EXTRA = ["--offload-to-cpu", "--vae-tiling"];
export const DEFAULT_TIMEOUT_S = 600, MAX_TIMEOUT_S = 3600;
/** Opciones que Pradera ya pone: las «opciones extra» no pueden repetirlas (dos valores para lo mismo = resultado impredecible). */
const MANAGED = new Set(["-p", "--prompt", "-o", "--output", "-W", "--width", "-H", "--height", "-s", "--seed", "--steps", "--cfg-scale", "--diffusion-model", "--llm", "--vae", "-m", "--model"]);

export interface LocalImageCfg {
  exe: string; model: string; llm: string; vae: string;
  extraArgs?: string[]; timeoutS?: number;
  /** SOLO para pruebas: argumentos que van ANTES de los de sd-cli (para correr un guion de Node en vez del programa real). Nunca sale de los ajustes. */
  prefixArgs?: string[];
}
export interface LocalImageOpts { prompt: string; width: number; height: number; seed: number; steps: number; cfg: number; out: string }
export interface LocalImageResult { archivo: string; semilla: number; ancho: number; alto: number; pasos: number; ms: number }

/** Lo que la persona puso en los ajustes (vacío = sin configurar). */
export function cfgFromSettings(get: (key: string) => unknown): LocalImageCfg {
  const s = (k: string) => String(get(k) ?? "").trim();
  const extra = get("localImage.extraArgs"), t = Number(get("localImage.timeoutSeconds"));
  return { exe: s("localImage.exe"), model: s("localImage.model"), llm: s("localImage.llm"), vae: s("localImage.vae"),
    extraArgs: Array.isArray(extra) ? extra.map(String) : undefined, timeoutS: Number.isFinite(t) && t > 0 ? t : undefined };
}

/**
 * La configuración que usa una tarjeta «Imagen local»:
 *  - con conexión (`connection`): los datos de ESA conexión «Local · Imagen» (si el id no existe o es de otro tipo, error claro: nunca se cae en silencio a otros ajustes);
 *  - sin conexión: los ajustes `pradera.localImage.*`, como siempre.
 */
export function resolverCfgImagen(connection: unknown, get: (key: string) => unknown, buscar: (id: string) => { name?: string; kind?: string; imagenLocal?: { exe: string; model: string; llm: string; vae: string; extraArgs?: string[]; timeoutS?: number } } | undefined): LocalImageCfg {
  const id = String(connection ?? "").trim();
  if (!id) return cfgFromSettings(get);
  const c = buscar(id);
  if (!c) throw new Error(`La conexión de imagen local «${id}» no existe. Créala en Tools y MCP → Conexiones de IA → «Local · Imagen», o deja el campo vacío para usar los ajustes pradera.localImage.*.`);
  if (c.kind !== "imagelocal" || !c.imagenLocal) throw new Error(`«${c.name ?? id}» no es una conexión «Local · Imagen (stable-diffusion.cpp)».`);
  const s = c.imagenLocal, t = Number(s.timeoutS);
  return { exe: String(s.exe ?? "").trim(), model: String(s.model ?? "").trim(), llm: String(s.llm ?? "").trim(), vae: String(s.vae ?? "").trim(),
    extraArgs: Array.isArray(s.extraArgs) ? s.extraArgs.map(String) : undefined, timeoutS: Number.isFinite(t) && t > 0 ? t : undefined };
}

const isFile = (p: string) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
/** Qué falta para poder generar: lista de problemas en español (vacía = todo está). No toca la GPU ni ejecuta nada. */
export function missingLocalImage(cfg: LocalImageCfg): string[] {
  const out: string[] = [];
  const need: Array<[string, string, string]> = [[cfg.exe, "el programa sd-cli", "pradera.localImage.exe"], [cfg.model, "el modelo de difusión (.gguf)", "pradera.localImage.model"], [cfg.llm, "el modelo de texto (Qwen3, .gguf)", "pradera.localImage.llm"], [cfg.vae, "el VAE (.safetensors)", "pradera.localImage.vae"]];
  for (const [p, what, key] of need) {
    if (!p) out.push(`falta configurar ${what} (ajuste ${key})`);
    else if (!isFile(p)) out.push(`no encuentro ${what} en «${p}» (revisa ${key})`);
  }
  return out;
}

/** Valida y normaliza lo que pidió la tarjeta. Los errores dicen qué campo y qué rango. */
export function normalizeLocalImage(o: { prompt?: unknown; preset?: unknown; width?: unknown; height?: unknown; seed?: unknown; steps?: unknown; cfg?: unknown }): Omit<LocalImageOpts, "out"> {
  const prompt = String(o.prompt ?? "").trim();
  if (!prompt) throw new Error("Falta describir la imagen («Qué quieres ver»).");
  if (prompt.length > PROMPT_MAX) throw new Error(`La descripción es demasiado larga (${prompt.length} caracteres; máximo ${PROMPT_MAX}).`);
  if (prompt.includes("\0")) throw new Error("La descripción trae un carácter nulo: no es texto válido.");
  const preset = String(o.preset ?? "").trim();
  let width: number, height: number;
  if (preset && preset !== "custom") {
    const p = PRESETS[preset]; if (!p) throw new Error(`Formato desconocido «${preset}» (usa ${Object.keys(PRESETS).join(", ")} o «custom»).`);
    [width, height] = p;
  } else {
    width = o.width === undefined || o.width === "" ? 768 : Number(o.width); height = o.height === undefined || o.height === "" ? 1024 : Number(o.height);
  }
  for (const [n, v] of [["ancho", width], ["alto", height]] as const) {
    if (!Number.isInteger(v) || v < DIM_MIN || v > DIM_MAX) throw new Error(`El ${n} debe ser un entero entre ${DIM_MIN} y ${DIM_MAX} (llegó ${String(v)}).`);
    if (v % 16 !== 0) throw new Error(`El ${n} debe ser múltiplo de 16 (llegó ${v}; prueba ${Math.round(v / 16) * 16}).`);
  }
  if (width * height > DIM_AREA_MAX) throw new Error(`La imagen es demasiado grande (${width}x${height}): máximo ${DIM_AREA_MAX} píxeles en total.`);
  const steps = o.steps === undefined || o.steps === "" ? 4 : Number(o.steps);
  if (!Number.isInteger(steps) || steps < 1 || steps > STEPS_MAX) throw new Error(`Los pasos deben ser un entero entre 1 y ${STEPS_MAX} (llegó ${String(o.steps)}).`);
  const cfg = o.cfg === undefined || o.cfg === "" ? 1 : Number(o.cfg);
  if (!Number.isFinite(cfg) || cfg < 0 || cfg > 20) throw new Error(`La guía (cfg) debe estar entre 0 y 20 (llegó ${String(o.cfg)}).`);
  let seed: number;
  if (o.seed === undefined || o.seed === "" || Number(o.seed) < 0) seed = randomBytes(4).readUInt32BE(0) % 2_147_483_647;     // al azar, pero se informa para repetirla
  else { seed = Number(o.seed); if (!Number.isInteger(seed) || seed > 4_294_967_295) throw new Error(`La semilla debe ser un entero entre 0 y 4294967295 (llegó ${String(o.seed)}).`); }
  return { prompt, width, height, seed, steps, cfg };
}

/** Los argumentos exactos de sd-cli. El prompt va como UN argumento, tal cual. */
export function buildArgs(cfg: LocalImageCfg, o: LocalImageOpts): string[] {
  const extra = cfg.extraArgs ?? DEFAULT_EXTRA;
  for (const a of extra) { if (typeof a !== "string") throw new Error("Las opciones extra (pradera.localImage.extraArgs) deben ser una lista de textos."); if (MANAGED.has(a.split("=")[0])) throw new Error(`La opción extra «${a}» ya la pone Pradera (modelo, tamaño, semilla, pasos o descripción): quítala de pradera.localImage.extraArgs.`); }
  return [...(cfg.prefixArgs ?? []), "--diffusion-model", cfg.model, "--llm", cfg.llm, "--vae", cfg.vae, "--steps", String(o.steps), "--cfg-scale", String(o.cfg),
    "-W", String(o.width), "-H", String(o.height), "-s", String(o.seed), ...extra, "-p", o.prompt, "-o", o.out];
}

// ---------------------------------------------------------------- cola: una generación a la vez (compartida con el video local: sdcola.ts)
export const imageStats = sdStats;
const enqueue = enqueueSd;
export const encolarImagenLocal = enqueueSd;

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function isPng(file: string): boolean {
  try { const fd = fs.openSync(file, "r"); try { const b = Buffer.alloc(8); const n = fs.readSync(fd, b, 0, 8, 0); return n === 8 && b.equals(PNG) && fs.fstatSync(fd).size > 67; } finally { fs.closeSync(fd); } } catch { return false; }
}
const tailText = (s: string, n = 600) => { const t = s.trim(); return t.length > n ? "…" + t.slice(t.length - n) : t; };

/**
 * Genera la imagen. `out` es la ruta final (se le pone .png si no la trae). Espera su turno si hay otra generación en curso.
 * Errores en español: qué falta, qué rechazó el programa o cuánto tardó.
 */
export async function generateLocalImage(cfg: LocalImageCfg, req: Omit<LocalImageOpts, "out"> & { out: string }, hooks: { onLog?: (l: string) => void; onQueued?: () => void } = {}): Promise<LocalImageResult> {
  const missing = missingLocalImage(cfg);
  if (missing.length) throw new Error(`La generación de imagen local no está lista: ${missing.join("; ")}. ${DOCS_HINT}`);
  let out = path.resolve(req.out); if (!/\.png$/i.test(out)) out += ".png";
  const o: LocalImageOpts = { ...req, out };
  buildArgs(cfg, { ...o, out: "x.png" });               // valida las opciones extra ANTES de esperar turno
  if (imageStats.live > 0) hooks.onQueued?.();
  return encolarImagenLocal(async () => {
    const t0 = Date.now(), dir = path.dirname(out), tmp = path.join(dir, `.${path.basename(out, ".png")}-${randomBytes(4).toString("hex")}.tmp.png`);
    await fs.promises.mkdir(dir, { recursive: true });
    const timeoutS = Math.min(MAX_TIMEOUT_S, Math.max(1, cfg.timeoutS ?? DEFAULT_TIMEOUT_S));
    let lastLine = "";
    try {
      const r = await spawnLimited({ cmd: cfg.exe, args: buildArgs(cfg, { ...o, out: tmp }), cwd: path.dirname(cfg.exe), env: minimalEnv(), timeoutMs: timeoutS * 1000, maxOutput: 200_000,
        onChunk: (_k, t) => { for (const l of t.split("\n")) { const x = l.trim(); if (x) { lastLine = x; hooks.onLog?.(x.slice(0, 300)); } } } });
      if (r.timedOut) throw new Error(`La generación tardó más de ${timeoutS} s y se detuvo (se cerró el programa y todo lo que lanzó). Prueba menos pasos o una imagen más chica, o sube pradera.localImage.timeoutSeconds.`);
      if (r.spawnError) throw new Error(`No pude arrancar «${cfg.exe}»: ${r.spawnError.code === "ENOENT" ? "no existe" : r.spawnError.code === "EACCES" || r.spawnError.code === "EPERM" ? "no tengo permiso para ejecutarlo" : r.spawnError.message}. ${DOCS_HINT}`);
      if (r.code !== 0) throw new Error(`sd-cli terminó con error (código ${r.code}): ${tailText(r.stderr || r.stdout || lastLine) || "sin mensaje"}`);
      if (!isPng(tmp)) throw new Error(`sd-cli terminó sin crear una imagen PNG válida${lastLine ? ` (última línea: ${tailText(lastLine, 200)})` : ""}.`);
      await fs.promises.rename(tmp, out);
      return { archivo: out, semilla: o.seed, ancho: o.width, alto: o.height, pasos: o.steps, ms: Date.now() - t0 };
    } finally { await fs.promises.rm(tmp, { force: true }).catch(() => undefined); }
  });
}
