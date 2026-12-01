/**
 * Volumen final del montaje (2026-11-22): la mezcla de la página (voz + música + efectos) sale baja (corrida real: −25,2 LUFS) y la regla de
 * `hoja.ts` pide −14 LUFS. Aquí se normaliza el MP4 ya escrito con ffmpeg `loudnorm` en DOS pasadas (la 1.ª mide, la 2.ª aplica con lo medido, lineal),
 * copiando el video sin recodificarlo. Sin ffmpeg el MP4 queda como salió y se avisa (nunca rompe el render).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { spawnLimited, minimalEnv, type SpawnOut } from "./code";
import { findFfmpeg } from "./videolocal";

export const LUFS_MONTAJE = -14, PICO_VERDADERO_MONTAJE = -1.5, LRA_MONTAJE = 11;
export interface MedidaLoudnorm { input_i: string; input_tp: string; input_lra: string; input_thresh: string; target_offset: string }
export interface ResultadoLoudnorm { aplicado: boolean; motivo?: string; antes?: number; objetivo: number }
type Lanzar = (o: { cmd: string; args: string[]; cwd?: string; env: NodeJS.ProcessEnv; timeoutMs: number; maxOutput: number }) => Promise<Pick<SpawnOut, "code" | "stderr" | "timedOut" | "spawnError">>;

/** Filtro de la 1.ª pasada (solo mide; el JSON sale por stderr). */
export const filtroMedir = (obj = LUFS_MONTAJE) => `loudnorm=I=${obj}:TP=${PICO_VERDADERO_MONTAJE}:LRA=${LRA_MONTAJE}:print_format=json`;
/** Filtro de la 2.ª pasada con lo medido en la 1.ª. */
export const filtroAplicar = (m: MedidaLoudnorm, obj = LUFS_MONTAJE) =>
  `loudnorm=I=${obj}:TP=${PICO_VERDADERO_MONTAJE}:LRA=${LRA_MONTAJE}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=summary`;

/** Saca el bloque JSON que imprime loudnorm al final de stderr. */
export function medidaDeStderr(stderr: string): MedidaLoudnorm | null {
  const m = /\{[^{}]*"input_i"[^{}]*\}/.exec(stderr); if (!m) return null;
  try { const j = JSON.parse(m[0]) as MedidaLoudnorm; return [j.input_i, j.input_tp, j.input_lra, j.input_thresh, j.target_offset].every(v => Number.isFinite(Number(v))) ? j : null; } catch { return null; }
}

export async function normalizarMp4(mp4: string, o: { ffmpeg?: string; objetivo?: number; lanzar?: Lanzar } = {}): Promise<ResultadoLoudnorm> {
  const objetivo = o.objetivo ?? LUFS_MONTAJE, ff = o.ffmpeg ?? findFfmpeg();
  if (!ff) return { aplicado: false, motivo: "sin ffmpeg: el audio queda como salió de la mezcla", objetivo };
  const run = o.lanzar ?? spawnLimited, env = minimalEnv(), cwd = path.dirname(mp4);
  const p1 = await run({ cmd: ff, args: ["-hide_banner", "-nostats", "-i", mp4, "-vn", "-af", filtroMedir(objetivo), "-f", "null", "-"], cwd, env, timeoutMs: 120_000, maxOutput: 200_000 });
  const med = p1.code === 0 ? medidaDeStderr(p1.stderr) : null;
  if (!med) return { aplicado: false, motivo: `no pude medir el volumen (${p1.spawnError?.message ?? `código ${p1.code}`})`, objetivo };
  const antes = Number(med.input_i), tmp = `${mp4}.loudnorm.mp4`;
  const p2 = await run({ cmd: ff, args: ["-hide_banner", "-nostats", "-y", "-i", mp4, "-map", "0:v?", "-map", "0:a", "-c:v", "copy", "-af", filtroAplicar(med, objetivo), "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp], cwd, env, timeoutMs: 180_000, maxOutput: 200_000 });
  if (p2.code !== 0 || !fs.existsSync(tmp) || fs.statSync(tmp).size < 64) { fs.rmSync(tmp, { force: true }); return { aplicado: false, motivo: `la 2.ª pasada falló (${p2.spawnError?.message ?? `código ${p2.code}`})`, antes, objetivo }; }
  fs.rmSync(mp4, { force: true }); fs.renameSync(tmp, mp4);
  return { aplicado: true, antes, objetivo };
}
