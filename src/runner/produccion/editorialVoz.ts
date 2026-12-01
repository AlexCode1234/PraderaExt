/**
 * EDITORIAL · voz en UNA sola toma con tiempos por palabra.
 *  - ElevenLabs (el motor del bot): POST /v1/text-to-speech/{voz}/with-timestamps entrega el audio y la alineación por carácter; la timeline sale de esa toma.
 *  - Voz local (System.Speech de Windows): marcas de palabra del propio motor, como hacía preparar.py. Sin silencios acortados.
 * La llave nunca sale de aquí: va solo en el encabezado `xi-api-key` y todo texto que sube a un error pasa por `limpiar`.
 */
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { baseSegura, ELEVEN_MODELO, limpiar, type ElevenCfg } from "../eleven";

export interface TokenVoz { texto: string; habla: string; escena: number; golpe: boolean; a: number; b: number }
export interface PalabraT { texto: string; habla: string; escena: number; golpe: boolean; t: number; fin: number }
export interface ResultadoVoz { archivo: string; duracion: number; palabras: PalabraT[]; motor: string; toma: "una sola llamada"; detalle: string }

/** `texto|como_se_lee#` → texto visible, texto que se habla y marca de golpe. */
export function tokensDe(voces: string[]): { tokens: TokenVoz[]; habla: string } {
  const tokens: TokenVoz[] = []; let habla = "";
  voces.forEach((voz, escena) => {
    for (let raw of voz.split(/\s+/).filter(Boolean)) {
      let golpe = false; if (raw.includes("#")) { golpe = true; raw = raw.replace(/#\w*/, ""); }
      const [disp, spk] = raw.split("|"), d = disp.replace(/_/g, " "), s = (spk ?? disp).replace(/_/g, " "), a = habla.length;
      habla += s + " "; tokens.push({ texto: d, habla: s, escena, golpe, a, b: habla.length - 1 });
    }
  });
  return { tokens, habla: habla.trim() };
}
const ffmpeg = (args: string[]): Promise<void> => new Promise((res, rej) => execFile("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true, maxBuffer: 1e7 }, e => (e ? rej(new Error("ffmpeg: " + e.message.slice(0, 300))) : res())));
function duracionWav(f: string): number { const b = fs.readFileSync(f); const sr = b.readUInt32LE(24), ch = b.readUInt16LE(22), bits = b.readUInt16LE(34); const i = b.indexOf("data", 12, "latin1"); return b.readUInt32LE(i + 4) / (sr * ch * bits / 8); }

export interface OpcionesEleven { cfg: ElevenCfg; voiceId: string; model?: string; velocidad?: number }
/** Mapea la alineación por carácter a los tokens: el tiempo de cada palabra es el inicio de su primera letra. */
export function palabrasDeAlineacion(tokens: TokenVoz[], al: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }, lead = 0): PalabraT[] {
  const n = al.characters.length;
  return tokens.map(k => {
    let ini = Math.min(k.a, n - 1), fin = Math.min(k.b - 1, n - 1);
    while (ini < fin && /\s/.test(al.characters[ini])) ini++;
    const t = al.character_start_times_seconds[ini] + lead, f = (al.character_end_times_seconds[Math.max(ini, fin)] ?? al.character_start_times_seconds[ini]) + lead;
    return { texto: k.texto, habla: k.habla, escena: k.escena, golpe: k.golpe, t: Math.round(t * 1000) / 1000, fin: Math.round(f * 1000) / 1000 };
  });
}
export async function vozEleven(tokens: TokenVoz[], habla: string, o: OpcionesEleven, carpeta: string, lead = 0.3): Promise<ResultadoVoz> {
  const key = o.cfg.key?.trim(); if (!key) throw new Error("Falta la llave de ElevenLabs.");
  if (!/^[A-Za-z0-9]{6,40}$/.test(o.voiceId)) throw new Error("El id de la voz de ElevenLabs no es válido.");
  if (habla.length > 5000) throw new Error(`El guion hablado tiene ${habla.length} caracteres; ElevenLabs acepta 5000 por toma.`);
  const url = `${baseSegura(o.cfg.base)}/v1/text-to-speech/${encodeURIComponent(o.voiceId)}/with-timestamps?output_format=mp3_44100_128`;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 240_000); let j: { audio_base64?: string; alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } };
  try {
    const r = await fetch(url, { method: "POST", signal: ctl.signal, headers: { "xi-api-key": key, "content-type": "application/json" }, body: JSON.stringify({ text: habla, model_id: o.model?.trim() || ELEVEN_MODELO, voice_settings: { stability: .5, similarity_boost: .8, style: .15, use_speaker_boost: true, ...(o.velocidad ? { speed: o.velocidad } : {}) } }) });
    const cuerpo = await r.text(); if (!r.ok) throw new Error(`ElevenLabs respondió ${r.status}: ${limpiar(cuerpo.slice(0, 200), key)}`);
    j = JSON.parse(cuerpo);
  } catch (e) { throw new Error(limpiar((e as Error).message, key)); } finally { clearTimeout(timer); }
  if (!j.audio_base64 || !j.alignment) throw new Error("ElevenLabs no devolvió audio con alineación.");
  fs.mkdirSync(carpeta, { recursive: true }); const mp3 = path.join(carpeta, "voz-eleven.mp3"), wav = path.join(carpeta, "voz.wav");
  fs.writeFileSync(mp3, Buffer.from(j.audio_base64, "base64")); await ffmpeg(["-i", mp3, "-ar", "48000", "-ac", "1", wav]);
  const palabras = palabrasDeAlineacion(tokens, j.alignment, lead), dur = duracionWav(wav);
  return { archivo: wav, duracion: dur, palabras, motor: `ElevenLabs · ${o.model || ELEVEN_MODELO} · voz ${o.voiceId.slice(0, 4)}…`, toma: "una sola llamada", detalle: `${habla.length} caracteres, alineación por carácter` };
}

const TTS_PS1 = `param([string]$TextFile,[string]$Out,[int]$Rate=0,[string]$Voice="Sabina")
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -like "*$Voice*" -or $_.VoiceInfo.Culture.Name -like "es-*" } | Select-Object -First 1
if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
$s.Rate = $Rate; $vname = $s.Voice.Name
$text = [System.IO.File]::ReadAllText($TextFile, [System.Text.Encoding]::UTF8)
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile($Out, $fmt)
Register-ObjectEvent -InputObject $s -EventName SpeakProgress -SourceIdentifier sp | Out-Null
$s.Speak($text); $s.SetOutputToNull(); $s.Dispose()
$rows = Get-Event -SourceIdentifier sp | ForEach-Object { $a=$_.SourceEventArgs; [pscustomobject]@{pos=$a.CharacterPosition; n=$a.CharacterCount; ms=$a.AudioPosition.TotalMilliseconds} }
$obj = [pscustomobject]@{ voice=$vname; events=$rows }
[System.IO.File]::WriteAllText($Out + ".marcas.json", ($obj | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
Write-Output ("ok " + $rows.Count + " " + $vname)`;
/** Voz local: el reloj del motor corre a 16 kHz y el archivo sale a 24 kHz, por eso el tiempo real es marca / 1,5 (se valida contra el audio en preparar.py). */
export async function vozLocal(tokens: TokenVoz[], habla: string, carpeta: string, lead = 0.3, rate = 2): Promise<ResultadoVoz> {
  fs.mkdirSync(carpeta, { recursive: true }); const ps = path.join(carpeta, "tts.ps1"), txt = path.join(carpeta, "habla.txt"), crudo = path.join(carpeta, "voz-cruda.wav");
  fs.writeFileSync(ps, TTS_PS1, "utf8"); fs.writeFileSync(txt, habla, "utf8");
  await new Promise<void>(res => { const p = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps, "-TextFile", txt, "-Out", crudo, "-Rate", String(rate)], { windowsHide: true, stdio: "ignore" }); p.on("close", () => res()); p.on("error", () => res()); });
  const info = JSON.parse(fs.readFileSync(crudo + ".marcas.json", "utf8").replace(/^﻿/, "")) as { voice: string; events: Array<{ pos: number; ms: number }> };
  const wav = path.join(carpeta, "voz.wav"); await ffmpeg(["-i", crudo, "-ar", "48000", "-ac", "1", wav]);
  const dur = duracionWav(wav), ts = tokens.map(k => { const e = info.events.find(x => k.a <= x.pos && x.pos < k.b + 1); return e ? e.ms / 1000 / 1.5 : NaN; });
  if (ts.some(Number.isNaN)) throw new Error("La voz local no entregó marcas para todas las palabras.");
  const palabras = tokens.map((k, i) => ({ texto: k.texto, habla: k.habla, escena: k.escena, golpe: k.golpe, t: Math.round((ts[i] + lead) * 1000) / 1000, fin: Math.round(((ts[i + 1] ?? dur - 0.1) + lead) * 1000) / 1000 }));
  return { archivo: wav, duracion: dur, palabras, motor: `Windows System.Speech · ${info.voice}`, toma: "una sola llamada", detalle: "marcas de palabra del motor local" };
}
