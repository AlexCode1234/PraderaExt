import * as fs from "node:fs";
import * as path from "node:path";
import { spawnLimited, minimalEnv, type SpawnOpts, type SpawnOut } from "./code";
import type { NivelDirector } from "./director";
import type { AnimarRemotion, ClipEscena, SpecEscena } from "./produccion/produccion";

/**
 * REMOTION COMO TÉCNICA DE RENDER (2026-11-22). Remotion vive FUERA de Pradera, como sd-cli: un «estudio» (carpeta con node_modules de Remotion y el kit
 * `src/pradera/kit.tsx` + plantillas) que el usuario instala y apunta en `pradera.remotion.estudio`. Pradera no instala nada: escribe el TSX de la escena
 * en `src/gen/<id>/`, lo VALIDA antes (el TSX corre en Node al empaquetar y en Chromium al dibujar), y llama al CLI del estudio con `node` (sin shell),
 * cwd = el estudio, entorno mínimo y tope de tiempo, de a UNO (cola única: cada render usa todos los núcleos).
 * Licencia: Remotion es gratis para individuos y empresas de hasta 3 personas (el autor, uso propio, 2026-11-22). Plantillas basadas en Motion Architect (MIT).
 */
export const ESTUDIO_KIT = "src/pradera/kit.tsx";
export const ESTUDIO_CLI = "node_modules/@remotion/cli/remotion-cli.js";
export const PLANTILLAS_REMOTION = ["titular", "lista", "grafico", "ui-mock", "contador"] as const;
/** Lo ÚNICO que el TSX generado puede importar. `@remotion/*` solo lo que dibuja (nada de renderer, bundler, cli, lambda, google-fonts: tocan disco o red). */
export const IMPORTS_PERMITIDOS = ["remotion", "react", "../../pradera/kit", "@remotion/transitions", "@remotion/shapes", "@remotion/paths", "@remotion/noise", "@remotion/layout-utils", "@remotion/motion-blur"] as const;
/** Identificadores prohibidos en el TSX (fuera de textos y comentarios): disco, procesos, red, eval y escapes al entorno global. */
export const PROHIBIDOS = ["require", "process", "child_process", "fs", "net", "http", "https", "dgram", "tls", "worker_threads", "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Worker", "SharedWorker",
  "importScripts", "eval", "Function", "globalThis", "window", "document", "self", "location", "localStorage", "sessionStorage", "indexedDB", "navigator", "setTimeout", "setInterval",
  "dangerouslySetInnerHTML", "delayRender", "continueRender"] as const;
export const TSX_MAX = 40_000;
export const RENDER_TIMEOUT_MS = 6 * 60_000;

export interface RemotionCfg { estudio: string; node?: string; timeoutMs?: number }
/** Qué le falta al estudio para renderizar (vacío = listo). */
export function faltaRemotion(cfg: Partial<RemotionCfg> | undefined): string[] {
  const e = String(cfg?.estudio ?? "").trim();
  if (!e) return ["no hay estudio Remotion configurado (pradera.remotion.estudio)"];
  if (!fs.existsSync(e)) return [`no existe la carpeta del estudio Remotion: ${e}`];
  const out: string[] = [];
  if (!fs.existsSync(path.join(e, ESTUDIO_CLI))) out.push(`el estudio no tiene Remotion instalado (${ESTUDIO_CLI}): corre «npm install» en ${e}`);
  if (!fs.existsSync(path.join(e, ESTUDIO_KIT))) out.push(`el estudio no tiene el kit de Pradera (${ESTUDIO_KIT})`);
  return out;
}

// ---------------------------------------------------------------- validación del TSX generado
/** Quita comentarios y deja los textos entre comillas vacíos (conserva los saltos de línea). Las plantillas `…` quedan: su ${…} es código. */
export function sinTextos(src: string): { codigo: string; textos: string[] } {
  let out = "", i = 0;
  const textos: string[] = [];
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") { const f = src.indexOf("*/", i + 2); const fin = f < 0 ? src.length : f + 2; out += src.slice(i, fin).replace(/[^\n]/g, " "); i = fin; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, t = "";
      while (j < src.length && src[j] !== c && src[j] !== "\n") { if (src[j] === "\\") { t += src[j + 1] ?? ""; j += 2; continue; } t += src[j]; j++; }
      textos.push(t); out += c + " ".repeat(Math.max(0, j - i - 1)) + c; i = j + 1; continue;
    }
    out += c; i++;
  }
  return { codigo: out, textos };
}
/** Especificadores de módulo que importa el TSX (import … from "x", import "x", export … from "x"). */
export function importsDe(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,]+?\s+from\s+)?["']([^"'\n]+)["']/g)) out.push(m[1]);
  return out;
}
const permitido = (m: string) => (IMPORTS_PERMITIDOS as readonly string[]).includes(m) || /^@remotion\/(transitions|shapes|paths|noise|layout-utils|motion-blur)\/[\w-]+$/.test(m);
/**
 * Valida el TSX de una escena ANTES de escribirlo al estudio: imports solo de la lista blanca, nada de disco/red/procesos/eval, sin URLs, sin
 * `import()` dinámico, y debe exportar `Escena`. Devuelve los errores en español (el animador los recibe para corregir).
 */
export function validarTsxRemotion(src: string): { ok: boolean; errores: string[] } {
  const er: string[] = [];
  if (typeof src !== "string" || !src.trim()) return { ok: false, errores: ["El TSX está vacío."] };
  if (src.length > TSX_MAX) er.push(`El TSX tiene ${src.length} caracteres y el máximo es ${TSX_MAX}: usa las plantillas del kit.`);
  const { codigo, textos } = sinTextos(src);
  for (const m of importsDe(src)) if (!permitido(m)) er.push(`Import no permitido «${m}»: solo ${IMPORTS_PERMITIDOS.join(", ")} (y subrutas de @remotion/transitions…).`);
  if (/\bimport\s*\(/.test(codigo)) er.push("Nada de import() dinámico.");
  if (/\bimport\s*\.\s*meta\b/.test(codigo)) er.push("Nada de import.meta.");
  for (const p of PROHIBIDOS) if (new RegExp(`(^|[^\\w$.])${p}\\b`).test(codigo) || (p === "Function" && /\bnew\s+Function\b/.test(codigo))) er.push(`No se permite «${p}» (el TSX no toca disco, red, procesos ni el entorno global; todo sale del kit y de remotion).`);
  if (/\bconstructor\b|__proto__|\bprototype\b/.test(codigo) || textos.some(t => /^(constructor|__proto__|prototype)$/.test(t.trim()))) er.push("No se permite tocar constructor, prototype ni __proto__ (es la puerta a ejecutar texto como código).");
  if (/(^|[^\w$.])open\s*\(/.test(codigo)) er.push("No se permite abrir ventanas (open).");
  const mods = new Set(importsDe(src));
  const url = [...textos, codigo].find(t => /(?:https?:|file:|data:|wss?:)\/\//i.test(t)) ?? textos.find(t => !mods.has(t) && /(^|[\\/])\.\.([\\/]|$)/.test(t));
  if (url) er.push("Sin URLs ni archivos externos (http, file, data, ws, ../): la escena se dibuja solo con el kit.");
  if (!/export\s+(const|function)\s+Escena\b/.test(codigo)) er.push("Falta «export const Escena: React.FC = () => …» (el nombre exacto es Escena).");
  return { ok: !er.length, errores: [...new Set(er)] };
}
/** Saca el TSX de la respuesta del modelo (bloque ```tsx … ``` o el texto entero si ya es código). */
export function extraerTsx(t: string): string {
  const m = String(t ?? "").match(/```(?:tsx|ts|jsx|typescript)?[^\n]*\n([\s\S]*?)```/);
  return (m ? m[1] : String(t ?? "")).trim() + "\n";
}

// ---------------------------------------------------------------- render (cola única)
let cola: Promise<unknown> = Promise.resolve();
/** Corre `f` cuando termina lo anterior de la cola (un render Remotion a la vez en todo Pradera). */
export function enColaRemotion<T>(f: () => Promise<T>): Promise<T> { const r = cola.then(f, f); cola = r.catch(() => undefined); return r; }

export const ENTRADA_TSX = `// Generado por Pradera: no editar. Envuelve la escena del animador en el Marco del kit (fondo vivo, fuentes locales, paleta).
import React from "react";
import { Composition, registerRoot } from "remotion";
import { Marco, type PropsEscena } from "../../pradera/kit";
import { Escena } from "./Escena";

const Envuelta: React.FC<PropsEscena> = (p) => <Marco props={p}><Escena /></Marco>;
const Raiz: React.FC = () => (
  <Composition id="Escena" component={Envuelta} durationInFrames={120} fps={30} width={1080} height={1920}
    defaultProps={{ width: 1080, height: 1920, fps: 30, dur: 4, paleta: { fondo: "#0D1117", texto: "#F2EFE8", acento: "#4ADE80", acento2: "#F5A524" } } as PropsEscena}
    calculateMetadata={({ props }) => ({ width: props.width, height: props.height, fps: props.fps, durationInFrames: Math.max(1, Math.round(props.dur * props.fps)) })} />
);
registerRoot(Raiz);
`;
export interface PedidoRemotion { id: string; tsx: string; width: number; height: number; fps: number; dur: number; paleta: { fondo: string; texto: string; acento: string; acento2: string }; semilla?: number; out: string }
export type Lanzar = (o: SpawnOpts) => Promise<SpawnOut>;
const cola10 = (s: string, n = 700) => { const t = s.trim(); return t.length > n ? "…" + t.slice(t.length - n) : t; };
const idSeguro = (id: string) => String(id).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60) || "escena";
/** Argumentos del CLI (exportado para las pruebas): entrada relativa al estudio, composición «Escena», props en archivo. */
export function argsRender(cfg: RemotionCfg, dirRel: string, out: string, props: string): string[] {
  return [path.join(cfg.estudio, ESTUDIO_CLI), "render", `${dirRel}/entrada.tsx`, "Escena", out, `--props=${props}`, "--log=error", "--overwrite"];
}
/**
 * Renderiza UNA escena: valida el TSX, lo escribe en `<estudio>/src/gen/<id>/`, llama al CLI (en la cola única, con tope de tiempo) y deja el MP4 en `out`.
 * Lanza un Error con el motivo (validación, compilación o render) para que el animador corrija.
 */
export async function renderRemotion(cfg: RemotionCfg, p: PedidoRemotion, o: { lanzar?: Lanzar } = {}): Promise<{ archivo: string; ms: number }> {
  const falta = faltaRemotion(cfg); if (falta.length) throw new Error(falta.join("; "));
  const v = validarTsxRemotion(p.tsx); if (!v.ok) throw new Error("El TSX no pasó la validación: " + v.errores.join(" "));
  if (!(p.width >= 16 && p.height >= 16 && p.fps >= 1 && p.fps <= 60 && p.dur > 0 && p.dur <= 30)) throw new Error(`Tamaño o tiempo inválido (${p.width}x${p.height} a ${p.fps} fps, ${p.dur} s).`);
  const id = idSeguro(p.id), dirRel = `src/gen/${id}`, dir = path.join(cfg.estudio, dirRel), out = path.resolve(p.out);
  return enColaRemotion(async () => {
    await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.mkdir(path.dirname(out), { recursive: true });
    await fs.promises.writeFile(path.join(dir, "Escena.tsx"), p.tsx, "utf8");
    await fs.promises.writeFile(path.join(dir, "entrada.tsx"), ENTRADA_TSX, "utf8");
    const props = path.join(dir, "props.json");
    await fs.promises.writeFile(props, JSON.stringify({ width: Math.round(p.width / 2) * 2, height: Math.round(p.height / 2) * 2, fps: p.fps, dur: p.dur, paleta: p.paleta, semilla: p.semilla ?? 1 }), "utf8");
    const r = await (o.lanzar ?? spawnLimited)({ cmd: cfg.node || process.execPath, args: argsRender(cfg, dirRel, out, props), cwd: cfg.estudio, env: minimalEnv({ ELECTRON_RUN_AS_NODE: "1" }), timeoutMs: cfg.timeoutMs ?? RENDER_TIMEOUT_MS, maxOutput: 200_000 });
    if (r.spawnError) throw new Error(`No pude lanzar Remotion: ${r.spawnError.message}`);
    if (r.timedOut) throw new Error(`Remotion tardó más de ${Math.round((cfg.timeoutMs ?? RENDER_TIMEOUT_MS) / 1000)} s y se detuvo.`);
    if (r.code !== 0) throw new Error(`Remotion terminó con error (código ${r.code}): ${cola10(r.stderr || r.stdout) || "sin mensaje"}`);
    if (!fs.existsSync(out) || fs.statSync(out).size < 1000) throw new Error("Remotion terminó sin crear el MP4.");
    return { archivo: out, ms: r.ms };
  });
}
/** Cuadros del MP4 como JPEG (`dir/c0001.jpg`…) con el ffmpeg que trae el propio estudio (`remotion ffmpeg`); el primero es el póster de la escena. */
export async function cuadrosRemotion(cfg: RemotionCfg, mp4: string, dir: string, o: { lanzar?: Lanzar } = {}): Promise<string[]> {
  await fs.promises.mkdir(dir, { recursive: true });
  const r = await (o.lanzar ?? spawnLimited)({ cmd: cfg.node || process.execPath, args: [path.join(cfg.estudio, ESTUDIO_CLI), "ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", mp4, "-q:v", "3", path.join(dir, "c%04d.jpg")], cwd: cfg.estudio, env: minimalEnv({ ELECTRON_RUN_AS_NODE: "1" }), timeoutMs: 120_000, maxOutput: 100_000 });
  if (r.spawnError || r.timedOut || r.code !== 0) throw new Error(`No pude sacar los cuadros del clip Remotion: ${r.spawnError?.message ?? (r.timedOut ? "ffmpeg tardó demasiado" : cola10(r.stderr || r.stdout) || `código ${r.code}`)}`);
  const lista = (await fs.promises.readdir(dir)).filter(f => /^c\d{4}\.jpg$/.test(f)).sort().map(f => path.join(dir, f));
  if (!lista.length) throw new Error("ffmpeg no sacó ningún cuadro del clip Remotion.");
  return lista;
}

// ---------------------------------------------------------------- el animador Remotion (el modelo escribe el TSX)
/** Lo que el modelo recibe del kit: firmas cortas (el detalle y el criterio van en la skill «animacion-remotion»). */
export const API_KIT = `import { Zona, Titular, Lista, Grafico, Contador, UiMock, Chip, useEscena, progreso, resorte, entra, onda, ease, springs, FUENTES } from "../../pradera/kit";
- <Zona alinear="centro|inicio" gap={n}>…</Zona>: la zona segura (deja libres arriba 14 % y abajo 20 % para subtítulos).
- <Titular texto kicker? resalta={["palabra"]} tam={112} retraso={0} ritmo={4} />: titular cinético por palabras; flota en ola.
- <Lista titulo? items={[...]} retraso cada={1.1} />: cascada + indicador que recorre los ítems sin parar.
- <Grafico titulo? etiquetas valores unidad? resalta={i} />: barras con resorte, la resaltada late, un brillo barre.
- <Contador valor desde? prefijo? sufijo? etiqueta? retraso dura tam />: cifra que cuenta dentro de un aro que gira.
- <UiMock titulo mensajes={[{de:"yo"|"app", texto, citas?:[1,2]}]} retraso cada={34} />: ventana de app con turnos, cursor y citas que laten.
- <Chip texto retraso tono="acento|acento2|neutro" />: etiqueta en cápsula que respira.
- const { frame, fps, t, total, W, H, u, vertical, paleta } = useEscena(); u = 1 px en un lienzo de 1080 (multiplica todo tamaño por u).
- progreso(frame, desde, dura, curva?) 0→1 · resorte(frame, fps, retraso, springs.suave|vivo|rebote) · entra(p, distancia) estilo de entrada · onda(t, periodo, fase) −1..1 para el sub-movimiento.
- Fuentes locales: FUENTES.titular (display), FUENTES.cuerpo, FUENTES.serif, FUENTES.mono. Colores SOLO de paleta (fondo, texto, acento, acento2).`;
/** Prompt del animador Remotion para una escena (determinista; el sistema lleva la skill). */
export function promptRemotion(s: SpecEscena, o: { plantillas?: Record<string, string>; errores?: string[]; previo?: string } = {}): string {
  const elementos = s.tecnicas.map(t => `- «${t.elemento}» (${t.tecnica}): ${t.motivo}`).join("\n");
  const pl = Object.entries(o.plantillas ?? {}).map(([k, v]) => `--- plantilla «${k}» ---\n${v.trim()}`).join("\n\n");
  return [
    `Escribe el componente Remotion de la ESCENA ${s.escena} de ${s.de} (${s.beat}), ${s.duracion} s, aspecto ${s.aspecto}.`,
    `QUÉ SE VE: ${s.accion}${s.interaccion ? ` · ${s.interaccion}` : ""}`,
    `VOZ (va en subtítulos abajo, NO la repitas entera en pantalla; muestra la idea en grande): «${s.voz.texto}»`,
    `ELEMENTOS QUE ELIGIÓ EL DIRECTOR DE ARTE:\n${elementos}`,
    // línea que lee el motor (contextoCapacidades.tecnicasDelPedido): le carga al animador la skill animacion-remotion por la convención animacion-<técnica>
    `TÉCNICA DE LA ESCENA: remotion (${s.tecnicas.map(t => t.elemento.replace(/[().,;]/g, " ").trim()).filter(Boolean).join(", ") || "la escena entera"}). La escena entera va en Remotion con el kit de Pradera del estudio.`,
    `CÁMARA: ${s.camara.plano}, ${s.camara.movimiento} (${s.camara.motivo}). MUNDO: ${s.mundo.nombre} — ${s.mundo.descripcion}. PALETA: ${s.paleta.join(" ")}.`,
    "ACCIÓN Y ENCUADRE: el elemento principal cambia de estado, posición o forma para explicar algo durante todo el plano. Un pulso pequeño, partículas o un fondo en movimiento no cuentan como acción. Si el plano dura más de tres segundos, pasa de contexto a un detalle del elemento cuando se revela el dato. Mantén las piezas enteras y los rótulos legibles en cada encuadre.",
    `CONTEXTO: ${s.contexto.logline}${s.contexto.anterior ? ` · antes: ${s.contexto.anterior}` : ""}${s.contexto.siguiente ? ` · después: ${s.contexto.siguiente}` : ""}`,
    ...(s.contexto.continuidad ? [s.contexto.continuidad, ...s.sujetos.map(p => `${p.nombre}: ${p.diseno}, ${p.color}. ${p.ancla.join(", ")}`)] : []),
    `KIT (lo único que puedes usar además de remotion y react):\n${API_KIT}`,
    ...(pl ? [`PLANTILLAS BASE (parte de la que calce y cámbiala):\n${pl}`] : []),
    `REGLAS: exporta «export const Escena: React.FC = () => …»; imports SOLO de ${IMPORTS_PERMITIDOS.join(", ")}; nada de fs, red, procesos, window/document, URLs ni delayRender; todo tamaño × u; texto dentro de <Zona>; NADA queda quieto: después de entrar, cada pieza sigue con sub-movimiento (onda, un indicador que recorre, algo que late) hasta el último cuadro; la acción principal ocurre antes de la mitad.`,
    ...(o.errores?.length ? [`TU TSX ANTERIOR FALLÓ. Corrige esto:\n- ${o.errores.join("\n- ")}`] : []),
    ...(o.previo ? [`TU TSX ANTERIOR:\n\`\`\`tsx\n${o.previo.slice(0, 12000)}\n\`\`\``] : []),
    "Responde SOLO un bloque ```tsx con el archivo completo.",
  ].join("\n\n");
}
/** Plantillas base del estudio como texto (para el prompt). */
export function leerPlantillas(estudio: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of PLANTILLAS_REMOTION) { const f = path.join(estudio, "src", "pradera", "plantillas", `${p}.tsx`); try { out[p] = fs.readFileSync(f, "utf8"); } catch { /* falta una: el prompt sigue con las demás */ } }
  return out;
}
/** Sistema del animador Remotion (el oficio y el criterio van en la skill «animacion-remotion», que el motor carga aparte). */
export const SISTEMA_REMOTION = "Eres el animador Remotion de Pradera: escribes UN archivo TSX (React + remotion) por escena, a partir de las plantillas del kit de Pradera, legible a la primera y con sub-movimiento continuo. Respondes solo el bloque ```tsx.";
export interface OpcionesAnimadorRemotion {
  cfg: RemotionCfg; carpeta: string; width: number; height?: number; fps?: number; intentos?: number;
  /** Escalera propia del animador Remotion (con su skill); si falta, la que le pasa la producción. */ modelo?: NivelDirector[];
  /** Sistema del modelo (la skill «animacion-remotion»); lo pone quien registra. */ sistema?: string;
  render?: typeof renderRemotion; cuadros?: typeof cuadrosRemotion;
}
const tamanoDe = (aspecto: string, w: number): { width: number; height: number } => {
  const m = String(aspecto).match(/^(\d+):(\d+)$/), a = m ? Number(m[1]) : 9, b = m ? Number(m[2]) : 16;
  return { width: Math.round(w / 2) * 2, height: Math.round((w * b) / a / 2) * 2 };
};
/**
 * El animador Remotion: el modelo escribe el TSX → se valida → se renderiza → se sacan los cuadros. Si falla la validación o el render, el modelo recibe
 * el error y corrige (hasta `intentos`). Sube de peldaño en la escalera si un nivel no responde. Nunca lanza: devuelve ok:false con los motivos.
 */
export function animadorRemotion(o: OpcionesAnimadorRemotion): AnimarRemotion {
  return async (s, { modelo, aviso, corte, tsxPrevio }) => {
    const errores: string[] = [], plantillas = leerPlantillas(o.cfg.estudio), { width, height } = o.height ? { width: o.width, height: o.height } : tamanoDe(s.aspecto, o.width);
    const [fondo = "#0D1117", texto = "#F2EFE8", acento = "#4ADE80", acento2 = "#F5A524"] = s.paleta;
    let llamadas = 0, previo = tsxPrevio ?? "", ultimos: string[] = previo ? [s.accion] : [];
    const intentos = Math.max(1, o.intentos ?? 3);
    for (const nivel of (o.modelo?.length ? o.modelo : modelo) as NivelDirector[]) {
      for (let k = 0; k < intentos; k++) {
        let tsx = "";
        try { llamadas++; tsx = extraerTsx(await nivel.ia(o.sistema ?? "", promptRemotion(s, { plantillas, ...(ultimos.length ? { errores: ultimos, previo } : {}) }))); }
        catch (e) { errores.push(`${nivel.nombre}: ${(e as Error).message.slice(0, 200)}`); break; }      // el nivel no responde: sube de peldaño
        const v = validarTsxRemotion(tsx);
        if (tsxPrevio && tsx.trim() === tsxPrevio.trim()) { ultimos = ["Devolviste la animación observada. Aplica la edición del montaje."]; previo = tsx; continue; }
        if (!v.ok) { ultimos = v.errores; previo = tsx; aviso?.(`[remotion] escena ${s.escena}: el TSX no pasó la validación (${v.errores[0]})`); continue; }
        const version = corte ? `-v${corte}` : "";
        const base = path.join(o.carpeta, `escena-${s.escena}${version}`);
        try {
          const r = await (o.render ?? renderRemotion)(o.cfg, { id: `${s.episodio}-e${s.escena}${version}`, tsx, width, height, fps: o.fps ?? 30, dur: s.duracion, paleta: { fondo, texto, acento, acento2 }, semilla: s.escena, out: `${base}.mp4` });
          const frames = await (o.cuadros ?? cuadrosRemotion)(o.cfg, r.archivo, `${base}-cuadros`);
          await fs.promises.writeFile(`${base}.tsx`, tsx, "utf8").catch(() => undefined);
          aviso?.(`[remotion] escena ${s.escena}: ${frames.length} cuadros en ${Math.round(r.ms / 1000)} s`);
          return { ok: true, clip: { archivo: r.archivo, poster: frames[0], fps: o.fps ?? 30, frames, tsx } satisfies ClipEscena, errores, llamadas };
        } catch (e) { ultimos = [(e as Error).message.slice(0, 900)]; previo = tsx; aviso?.(`[remotion] escena ${s.escena}: ${ultimos[0].slice(0, 160)}`); }
      }
      if (ultimos.length) errores.push(...ultimos);
    }
    return { ok: false, errores: [...new Set(errores)], llamadas };
  };
}
