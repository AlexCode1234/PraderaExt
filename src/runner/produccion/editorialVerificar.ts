/**
 * EDITORIAL · autocrítica con datos sobre el MP4 final. NO hay puertas: todo lo que sale aquí son OBSERVACIONES para el juez y el ciclo de corrección.
 *  - desfase golpe ↔ palabra (>150 ms)   - silencios de la voz (>0,45 s)   - tramos quietos (>1,2 s)   - texto cortado o reducido   - loudness.
 */
import { execFile } from "node:child_process";
import type { DatosHtml } from "./editorialTimeline";
import { COMPOS_CAJA } from "./editorialCajas";

const W = 270, H = 480, FPS = 30;
export interface Observacion { tipo: "desfase" | "silencio" | "tramo-quieto" | "texto" | "audio" | "golpe"; detalle: string; t?: number; valor?: number }
export interface Verificacion {
  duracion: number; golpes: Array<{ escena: string; palabra: string; t_palabra: number; t_visual: number | null; desfase_ms: number | null; cambio: number }>; desfase_max_abs_ms: number;
  tramo_quieto_max_s: number; tramo_quieto_en_s: number; silencios_voz: { cantidad: number; max_s: number; lista: Array<{ en: number; s: number }> };
  audio: { lufs: number | null; lra: number | null; pico_dbfs: number | null }; texto: string[]; observaciones: Observacion[];
}
const correr = (bin: string, args: string[], bin_out = false): Promise<{ out: Buffer; err: string }> => new Promise((res, rej) => execFile(bin, args, { windowsHide: true, maxBuffer: 1 << 30, encoding: "buffer" } as never, (e, out, err) => (e && !bin_out && !(out as Buffer)?.length ? rej(new Error(String(err).slice(0, 300))) : res({ out: out as unknown as Buffer, err: String(err) }))));

export async function verificar(o: { mp4: string; voz: string; datos: DatosHtml; avisosTexto?: string[]; lead?: number; cajas?: Record<string, { x: number; y: number; w: number; h: number }> }): Promise<Verificacion> {
  const { out: raw } = await correr("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", o.mp4, "-vf", `scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"]);
  const fsz = W * H, n = Math.floor(raw.length / fsz), px = (k: number, x: number, y: number) => raw[k * fsz + y * W + x];
  const roi = (sceneId: string) => { const e = o.datos.escenas.find(s => s.id === sceneId)!, b = o.cajas?.[sceneId] ?? COMPOS_CAJA[e.compo] ?? COMPOS_CAJA.arriba; return { x0: Math.round(b.x / 4), x1: Math.round((b.x + b.w) / 4), y0: Math.round(b.y / 4), y1: Math.round((b.y + b.h) / 4) }; };
  const dif = (k: number, ref: number, r: { x0: number; x1: number; y0: number; y1: number }) => { let s = 0, c = 0; for (let y = r.y0; y < r.y1; y += 2) for (let x = r.x0; x < r.x1; x += 2) { s += Math.abs(px(k, x, y) - px(ref, x, y)); c++; } return s / c; };
  const act = (k: number, r: { x0: number; x1: number; y0: number; y1: number }) => { let s = 0, c = 0; for (let y = r.y0; y < r.y1; y += 2) for (let x = r.x0; x < r.x1; x += 2) { s += Math.abs(px(k, x, y) - px(k - 1, x, y)); c++; } return s / c; };
  const obs: Observacion[] = [], golpes: Verificacion["golpes"] = [];
  for (const b of o.datos.beats) {
    const esc = o.datos.escenas.find(s => s.id === b.escena)!, r = roi(b.escena);
    // la ventana se recorta a lo que es respuesta del golpe: no cuenta la transición que ENTRA a esta escena ni la que SALE hacia la siguiente (como la receta base, que arranca la ventana en el inicio de la escena)
    const tr = o.datos.trans ?? { dur: .36, pre: .22 }, iEsc = o.datos.escenas.indexOf(esc), entraFin = iEsc > 0 ? esc.start - tr.pre + tr.dur : 0, saleIni = o.datos.escenas[iEsc + 1] ? o.datos.escenas[iEsc + 1].start - tr.pre : Infinity;
    const a = Math.max(1, Math.round(Math.max(b.t_palabra - .45, entraFin) * FPS)), z = Math.min(n - 1, Math.round(Math.min(b.t_palabra + .45, saleIni) * FPS));
    if (z <= a + 2) { golpes.push({ escena: b.escena, palabra: b.palabra, t_palabra: b.t_palabra, t_visual: null, desfase_ms: null, cambio: 0 }); continue; }
    // el golpe es el momento en que el cambio de la zona llega a la mitad de lo que cambiará (como la receta base): las animaciones que anticipan el golpe no se toman por desfase
    const ref = Math.max(0, a - 1), d: number[] = []; for (let k = a; k <= z; k++) d.push(dif(k, ref, r));
    const fin = d[d.length - 1], movBase = d[0]; let tv: number | null = null; if (fin - movBase > 1.2) { const kk = d.findIndex(x => x >= movBase + (fin - movBase) * .5); tv = (a + kk) / FPS; }
    const exceso = fin - movBase;
    const dm = tv == null ? null : Math.round((tv - b.t_palabra) * 1000);
    golpes.push({ escena: b.escena, palabra: b.palabra, t_palabra: b.t_palabra, t_visual: tv == null ? null : Math.round(tv * 1000) / 1000, desfase_ms: dm, cambio: Math.round(exceso * 10) / 10 });
    if (dm != null && Math.abs(dm) > 150) obs.push({ tipo: "desfase", detalle: `escena «${esc.id}»: el golpe de «${b.palabra}» cae ${dm > 0 ? "+" : ""}${dm} ms respecto de la palabra`, t: b.t_palabra, valor: dm });
    if (tv == null) obs.push({ tipo: "golpe", detalle: `escena «${esc.id}»: no se ve un cambio claro en «${b.palabra}» (movimiento continuo o golpe invisible)`, t: b.t_palabra });
  }
  // tramos quietos: fracción de píxeles que cambian entre cuadros en la zona de contenido (el grano se descarta con un umbral por encima de su amplitud)
  let best = 0, cur = 0, at = 0; const y0 = 55, y1 = 370, quietos: number[] = [0, 0, 0, 0, 0, 0];
  for (let k = 6; k < n; k++) { let c = 0, tot = 0; for (let y = y0; y < y1; y += 2) for (let x = 0; x < W; x += 2) { if (Math.abs(px(k, x, y) - px(k - 6, x, y)) > 12) c++; tot++; } const quieto = c / tot < 0.0035; quietos.push(quieto ? 1 : 0); cur = quieto ? cur + 1 : 0; if (cur > best) { best = cur; at = k - cur + 1; } }
  const tramos: Array<{ en: number; s: number }> = []; for (let k = 0, run = 0; k <= quietos.length; k++) { if (quietos[k]) run++; else { if (run / FPS > 1.2) tramos.push({ en: (k - run + 1) / FPS, s: run / FPS }); run = 0; } }
  for (const t of tramos) obs.push({ tipo: "tramo-quieto", detalle: `${t.s.toFixed(2)} s sin cambio visible desde ${t.en.toFixed(2)} s`, t: t.en, valor: t.s });
  const sd = (await correr("ffmpeg", ["-hide_banner", "-i", o.voz, "-af", "silencedetect=noise=-38dB:d=0.45", "-f", "null", "-"], true)).err, lista: Array<{ en: number; s: number }> = [], lead = o.lead ?? 0.3;
  const dv = Number(/Duration: (\d+):(\d+):(\d+\.\d+)/.exec(sd)?.slice(1).reduce((a, x, i) => a + Number(x) * [3600, 60, 1][i], 0) ?? 0);
  for (const m of sd.matchAll(/silence_start: ([0-9.]+)[\s\S]*?silence_duration: ([0-9.]+)/g)) { const en = Number(m[1]), s = Number(m[2]); if (en > .15 && en + s < dv - .3) lista.push({ en: Math.round((en + lead) * 100) / 100, s: Math.round(s * 1000) / 1000 }); }
  for (const s of lista) obs.push({ tipo: "silencio", detalle: `silencio de ${s.s.toFixed(2)} s en la voz a los ${s.en.toFixed(2)} s`, t: s.en, valor: s.s });
  const lo = (await correr("ffmpeg", ["-hide_banner", "-i", o.mp4, "-af", "ebur128=peak=true", "-f", "null", "-"], true)).err, num = (re: RegExp) => { const m = [...lo.matchAll(re)]; return m.length ? Number(m.at(-1)![1]) : null; };
  const audio = { lufs: num(/I:\s+(-?[0-9.]+) LUFS/g), lra: num(/LRA:\s+([0-9.]+) LU/g), pico_dbfs: num(/Peak:\s+(-?[0-9.]+) dBFS/g) };
  if (audio.lufs != null && (audio.lufs < -19 || audio.lufs > -12)) obs.push({ tipo: "audio", detalle: `sonoridad ${audio.lufs} LUFS (objetivo -16)`, valor: audio.lufs });
  for (const t of o.avisosTexto ?? []) obs.push({ tipo: "texto", detalle: t });
  const ds = golpes.map(g => Math.abs(g.desfase_ms ?? 0));
  return { duracion: Math.round(n / FPS * 100) / 100, golpes, desfase_max_abs_ms: ds.length ? Math.max(...ds) : 0, tramo_quieto_max_s: Math.round(best / FPS * 1000) / 1000, tramo_quieto_en_s: Math.round(at / FPS * 100) / 100, silencios_voz: { cantidad: lista.length, max_s: lista.length ? Math.max(...lista.map(s => s.s)) : 0, lista }, audio, texto: o.avisosTexto ?? [], observaciones: obs };
}
