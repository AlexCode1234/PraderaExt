/**
 * EFECTOS DEL PLAN DE SONIDO, GENERADOS (2026-11-21, fase 2). Módulo puro: la conexión, el disco y la hora los entrega el motor.
 *
 * Toma `guion.audio.sonido[]`, genera cada efecto con `promptSfx` + ElevenLabs SFX v3 y lo devuelve como `audio.efectos` (archivo + segundo + ganancia)
 * para que el render lo mezcle. Reglas: tope por video (MAX_SFX_POR_VIDEO), caché por contenido (prompt + modelo + duración + loop: un efecto igual
 * nunca se paga dos veces, ni entre corridas), y NUNCA falla el video: sin conexión o con un efecto que falla, avisa y sigue sin esos efectos.
 * No usa `colocarEfectos` (oido.ts): necesita el navegador y aquí cada efecto ya tiene su escena o su `at`.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { baseSegura, ELEVEN_SFX_MODELO, ELEVEN_SFX_SEG } from "./eleven";
import { promptSfx, type CapaSonido, type EfectoPlan } from "./sonido";

export const MAX_SFX_POR_VIDEO = 8;
export const LICENCIA_SFX = "ElevenLabs-pago";
/** Duración que se pide por capa: el ambiente cubre su escena (en loop), los pasos hasta 4 s, los golpes los deja a la duración que el modelo estime. */
export const SFX_SEG_MAX_FOL = 4;
const PRIORIDAD: Record<CapaSonido, number> = { SFX: 0, AMB: 1, FOL: 2 };

export interface PedidoSfx { text: string; model: string; seconds?: number; loop: boolean }
export interface SfxIO { leer(file: string): Promise<Buffer | undefined>; escribir(file: string, bytes: Buffer): Promise<void> }
export interface SfxUsado { prompt: string; archivo: string; escena: number; capa: CapaSonido; at: number; ganancia: number; nivel_voz_db: number; loop: boolean; modelo: string; seconds?: number; reutilizado: boolean; licencia: typeof LICENCIA_SFX }
export interface SfxResultado { efectos: Array<{ archivo: string; at: number; ganancia: number }>; usados: SfxUsado[]; avisos: string[] }

const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
/** Ganancia lineal de un nivel en dB relativo a la voz (la voz va a 1): -8 dB → 0,398. Acotada a 0–4, el rango del render. */
export const gananciaDeNivel = (db: number): number => Math.min(4, Math.max(0, Math.round(10 ** (db / 20) * 1000) / 1000));
export const huellaSfx = (p: PedidoSfx, conexion: string, base = ""): string => sha(JSON.stringify({ text: p.text, model: p.model, seconds: p.seconds ?? null, loop: p.loop, conexion, base: baseSegura(base) }));

const bloqueos = new Map<string, Promise<void>>();
/** Un efecto por contenido: si ya está en la caché (y su huella coincide) no se genera; si no, se genera y se guarda. */
export async function sfxConCache(o: { dir: string; pedido: PedidoSfx; conexion: string; base?: string; io: SfxIO; generar(p: PedidoSfx): Promise<Buffer>; ahora?: () => string }): Promise<{ archivo: string; reutilizado: boolean }> {
  const huella = huellaSfx(o.pedido, o.conexion, o.base), archivo = path.join(o.dir, `sfx-${huella.slice(0, 24)}.mp3`), meta = archivo + ".pradera-sfx.json";
  const clave = process.platform === "win32" ? path.resolve(archivo).toLowerCase() : path.resolve(archivo), anterior = bloqueos.get(clave) ?? Promise.resolve();
  let liberar!: () => void; const turno = new Promise<void>(r => { liberar = r; }); bloqueos.set(clave, turno);
  await anterior;
  try {
    const [m, bytes] = await Promise.all([o.io.leer(meta), o.io.leer(archivo)]);
    if (m && bytes?.length) { try { const d = JSON.parse(m.toString("utf8")) as { huella?: string; audio?: string }; if (d.huella === huella && d.audio === sha(bytes)) return { archivo, reutilizado: true }; } catch { /* caché incompleta: se genera de nuevo */ } }
    const audio = await o.generar(o.pedido);
    if (!audio.length) throw new Error("ElevenLabs no entregó el efecto.");
    await o.io.escribir(archivo, audio);
    await o.io.escribir(meta, Buffer.from(JSON.stringify({ proveedor: "elevenlabs", modelo: o.pedido.model, conexion: o.conexion, huella, audio: sha(audio), creada: o.ahora?.() ?? new Date().toISOString() }), "utf8"));
    return { archivo, reutilizado: false };
  } finally { liberar(); if (bloqueos.get(clave) === turno) bloqueos.delete(clave); }
}

/** Qué efectos se piden (y cuántos quedan fuera por el tope): primero los golpes (SFX), luego los ambientes y al final los pasos. */
export function planificarSfx(sonido: EfectoPlan[], escenas: Array<{ ini: number; dur: number }>, max: number): { items: Array<{ e: EfectoPlan; at: number; pedido: PedidoSfx }>; omitidos: number } {
  const validos = sonido.filter(e => escenas[e.escena - 1]).map((e, i) => ({ e, i }));
  validos.sort((a, b) => PRIORIDAD[a.e.capa] - PRIORIDAD[b.e.capa] || a.i - b.i);
  const tope = Math.max(0, Math.floor(max)), tomados = validos.slice(0, tope);
  const r1 = (n: number) => Math.round(n * 10) / 10, clamp = (n: number, hasta: number) => r1(Math.min(hasta, Math.max(ELEVEN_SFX_SEG[0], n)));
  const items = tomados.map(({ e }) => {
    const esc = escenas[e.escena - 1];
    const seconds = e.capa === "AMB" ? clamp(esc.dur, ELEVEN_SFX_SEG[1]) : e.capa === "FOL" ? clamp(esc.dur, SFX_SEG_MAX_FOL) : undefined;
    return { e, at: Math.round((e.at ?? esc.ini) * 1000) / 1000, pedido: { text: promptSfx(e), model: ELEVEN_SFX_MODELO, ...(seconds !== undefined ? { seconds } : {}), loop: e.loop ?? e.capa === "AMB" } };
  });
  return { items, omitidos: validos.length - tomados.length };
}

/** Genera (o reutiliza de la caché) los efectos del plan. Nunca lanza: lo que no se pudo queda como aviso. */
export async function generarSfxDelPlan(o: { sonido: EfectoPlan[]; escenas: Array<{ ini: number; dur: number }>; max?: number; conexion?: string; base?: string; dir: string; io: SfxIO; generar(p: PedidoSfx): Promise<Buffer>; ahora?: () => string }): Promise<SfxResultado> {
  const res: SfxResultado = { efectos: [], usados: [], avisos: [] };
  if (!o.sonido.length) return res;
  if (!o.conexion) { res.avisos.push(`Sin conexión de ElevenLabs: no generé los ${o.sonido.length} efecto(s) de audio.sonido; el video sale sin ellos.`); return res; }
  const { items, omitidos } = planificarSfx(o.sonido, o.escenas, o.max ?? MAX_SFX_POR_VIDEO);
  if (o.sonido.length > items.length + omitidos) res.avisos.push(`${o.sonido.length - items.length - omitidos} efecto(s) apuntan a una escena que no existe y se saltaron.`);
  if (omitidos) res.avisos.push(`Tope de efectos por video: ${items.length}; quedaron fuera ${omitidos} (los golpes SFX van primero, luego ambientes y pasos). Súbelo con «maxSfx» en la tarjeta.`);
  for (const it of items) {
    try {
      const r = await sfxConCache({ dir: o.dir, pedido: it.pedido, conexion: o.conexion, base: o.base, io: o.io, generar: o.generar, ahora: o.ahora });
      const ganancia = gananciaDeNivel(it.e.nivel_voz_db);
      res.efectos.push({ archivo: r.archivo, at: it.at, ganancia });
      res.usados.push({ prompt: it.pedido.text, archivo: r.archivo, escena: it.e.escena, capa: it.e.capa, at: it.at, ganancia, nivel_voz_db: it.e.nivel_voz_db, loop: it.pedido.loop, modelo: it.pedido.model, ...(it.pedido.seconds !== undefined ? { seconds: it.pedido.seconds } : {}), reutilizado: r.reutilizado, licencia: LICENCIA_SFX });
    } catch (err) { res.avisos.push(`No pude generar el efecto «${it.pedido.text.slice(0, 60)}» (escena ${it.e.escena}): ${(err as Error).message}`); }
  }
  return res;
}

/** Caché en disco (la carpeta se crea al escribir). */
export const ioDisco: SfxIO = {
  async leer(f) { try { return await fs.promises.readFile(f); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw e; } },
  async escribir(f, bytes) { await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(f, bytes); },
};
