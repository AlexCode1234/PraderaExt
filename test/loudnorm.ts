/**
 * Volumen final del montaje: un MP4 corto con audio bajo (≈ −25 LUFS, como la corrida real) sale a −14 LUFS (±1) medido con ffmpeg ebur128, el video se
 * copia sin recodificar y sin ffmpeg no se rompe nada. Usa el ffmpeg del equipo; si no hay, la prueba se salta con motivo (no pasa en falso).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { normalizarMp4, medidaDeStderr, filtroAplicar, LUFS_MONTAJE } from "../src/runner/loudnorm";
import { findFfmpeg } from "../src/runner/videolocal";

const ff = findFfmpeg();
const lufsDe = (f: string): number => {
  const r = spawnSync(ff, ["-hide_banner", "-nostats", "-i", f, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
  const m = [...(r.stderr ?? "").matchAll(/I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/g)].pop(); assert.ok(m, "ebur128 no dio LUFS integrado: " + (r.stderr ?? "").slice(-300)); return Number(m[1]);
};
const dirTmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "pradera-loudnorm-"));
/** MP4 de 4 s: video de prueba + voz/música sintética (tonos modulados) a bajo nivel. */
const mp4Bajo = (dir: string, volumen: number): string => {
  const f = path.join(dir, "bajo.mp4");
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=160x284:rate=15:duration=4", "-f", "lavfi", "-i", "sine=frequency=220:duration=4,tremolo=f=4:d=0.7", "-f", "lavfi", "-i", "sine=frequency=660:duration=4",
    "-filter_complex", `[1:a][2:a]amix=inputs=2:normalize=0,volume=${volumen}[a]`, "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", "-shortest", f], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr); return f;
};

test("medidaDeStderr y filtroAplicar: leen el JSON de loudnorm y arman la 2.ª pasada con lo medido (sin ffmpeg)", () => {
  const j = `[Parsed_loudnorm_0 @ 0x1] \n{\n\t"input_i" : "-25.20",\n\t"input_tp" : "-9.10",\n\t"input_lra" : "3.50",\n\t"input_thresh" : "-35.70",\n\t"output_i" : "-14.00",\n\t"target_offset" : "0.10"\n}\n`;
  const m = medidaDeStderr(j)!; assert.equal(m.input_i, "-25.20"); assert.equal(medidaDeStderr("sin json"), null); assert.equal(medidaDeStderr(j.replace("-25.20", "nan")), null);
  assert.match(filtroAplicar(m), /^loudnorm=I=-14:TP=-1\.5:LRA=11:measured_I=-25\.20:measured_TP=-9\.10:measured_LRA=3\.50:measured_thresh=-35\.70:offset=0\.10:linear=true/);
});

test("sin ffmpeg o con ffmpeg que falla: no rompe, deja el MP4 como estaba y dice por qué", async () => {
  const d = dirTmp(), f = path.join(d, "x.mp4"); fs.writeFileSync(f, "mp4-falso");
  const a = await normalizarMp4(f, { ffmpeg: "" }); assert.equal(a.aplicado, false); assert.match(a.motivo!, /sin ffmpeg/);
  const b = await normalizarMp4(f, { ffmpeg: "ff", lanzar: async () => ({ code: 1, stderr: "boom", timedOut: false }) }); assert.equal(b.aplicado, false); assert.match(b.motivo!, /no pude medir/);
  assert.equal(fs.readFileSync(f, "utf8"), "mp4-falso");
});

test("un MP4 con audio a ≈ −25 LUFS sale a −14 LUFS (±1), con el video copiado y la duración intacta", { skip: ff ? false : "sin ffmpeg en el equipo" }, async t => {
  const d = dirTmp(), f = mp4Bajo(d, 0.56), antes = lufsDe(f);
  assert.ok(antes < -20 && antes > -32, `punto de partida bajo: ${antes}`);
  const r = await normalizarMp4(f, { ffmpeg: ff });
  assert.equal(r.aplicado, true, r.motivo); assert.ok(Math.abs(r.antes! - antes) < 1, `la 1.ª pasada midió ${r.antes} vs ebur128 ${antes}`);
  const despues = lufsDe(f); t.diagnostic(`LUFS antes ${antes} → después ${despues}`); assert.ok(Math.abs(despues - LUFS_MONTAJE) <= 1, `LUFS final ${despues} (antes ${antes})`);
  const v = spawnSync(ff, ["-hide_banner", "-i", f], { encoding: "utf8" }).stderr; assert.match(v, /Video: h264/); assert.match(v, /Duration: 00:00:04/); assert.ok(!fs.existsSync(f + ".loudnorm.mp4"));
});
