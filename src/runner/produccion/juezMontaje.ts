import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as analisis from "../../../media/video/pradera-analisis.js";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import * as path from "node:path";
import { spawnLimited, minimalEnv } from "../code";
import { findFfmpeg } from "../videolocal";
import { mp4Info } from "../mp4info";
import { escribirAtomico } from "../bibliotecaVideo";
import type { VisionCritico } from "./critico";
import { CAMPOS_FALLA, enrutar, MAX_CORRECCIONES_JUEZ, type CampoFalla, type Falla, type Responsable } from "./veredicto";

/**
 * Hallazgo del juez. Formato nuevo (2026-11-27): `campo` (dónde: visual, composicion, subtitulo…), `t` (instante), `que` (qué falla), `como_corregir` y
 * `responsable`. `edicion` sigue siendo lo que se le pide a quien corrige (alias de `como_corregir`): los dictámenes guardados en el formato viejo
 * (`{id, aplica, escena, evidencia, edicion}`) se leen igual.
 */
export interface Hallazgo { id: string; aplica: boolean; escena: number; evidencia: string; edicion: string; campo?: CampoFalla; t?: number; que?: string; como_corregir?: string; responsable?: Responsable }
/** El hallazgo como falla localizada (valores por defecto para el formato viejo: campo visual, «que» = la evidencia, «como_corregir» = la edición). */
export function fallaDeHallazgo(h: Hallazgo): Falla {
  const campo = h.campo && (CAMPOS_FALLA as readonly string[]).includes(h.campo) ? h.campo : "visual";
  const donde = { campo, escena: h.escena, ...(typeof h.t === "number" && h.t >= 0 ? { t: h.t } : {}) };
  return { id: h.id, donde, que: (h.que?.trim() || h.evidencia).trim(), como_corregir: (h.como_corregir?.trim() || h.edicion).trim(), responsable: enrutar({ donde, responsable: h.responsable }) };
}
export interface Dictamen { archivo: string; sha256: string; estado: "apto" | "editar" | "pendiente"; hallazgos: Hallazgo[]; motivo?: string; intentos?: string[]; hoja?: string; juez?: string;
  /** «visual» = un motor con visión miró las hojas por escena; «sin-revision-visual» = nadie miró (la pieza queda marcada así, nunca «sin observaciones»). */
  revision?: "visual" | "sin-revision-visual";
  /** una hoja por escena (4 cuadros; el primero y el último son los cortes). */ hojas?: string[];
  /** la lista de chequeo contestada por escena con evidencia. */ chequeo?: ChequeoEscena[];
  /** el veredicto del medidor numérico, SEPARADO del visual. */ medidor?: ReglaMedidor[];
  /** donde el medidor y el juez visual se contradicen (gana el visual). */ contradicciones?: string[] }
/** Correcciones del montaje dentro de una corrida: es el tope único de la pieza (veredicto.ts), no un número propio. */
export const MAX_CORRECCIONES_MONTAJE = MAX_CORRECCIONES_JUEZ;
/** Observación que se le da al juez con SU id: quien la crea sabe con qué id volverá el hallazgo (sin depender del orden). Un texto suelto toma `obs-N` por posición (formato viejo). */
export interface Observacion { id: string; texto: string }
/** Id de la observación genérica de legibilidad que el juez antepone siempre. */
export const ID_OBSERVACION_GENERICA = "obs-1";
export const observacionesConId = (obs: ReadonlyArray<string | Observacion>, desde = 2): Observacion[] => obs.map((o, i) => (typeof o === "string" ? { id: `obs-${i + desde}`, texto: o } : o));

/** `drawtext` sin `fontfile` depende de Fontconfig, que los ffmpeg de Windows no traen configurado: el proceso cae y la hoja del juez queda sin reloj. */
export function fuenteReloj(existe: (f: string) => boolean = existsSync, plataforma: string = process.platform, windir = process.env.WINDIR || "C:\\Windows"): string | undefined {
  const candidatas = plataforma === "win32" ? ["arial.ttf", "segoeui.ttf", "tahoma.ttf", "verdana.ttf"].map(f => path.win32.join(windir, "Fonts", f))
    : plataforma === "darwin" ? ["/System/Library/Fonts/Supplemental/Arial.ttf", "/Library/Fonts/Arial.ttf", "/System/Library/Fonts/Helvetica.ttc"]
    : ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/dejavu/DejaVuSans.ttf", "/usr/share/fonts/TTF/DejaVuSans.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"];
  return candidatas.find(existe);
}
/** Reloj de cada cuadro de la hoja: el juez ubica sus hallazgos por instante del MP4. */
export function filtroReloj(fuente: string | undefined, desde = 0): string {
  // con «-ss» el reloj parte en 0; `desde` lo devuelve al instante del video completo
  const archivo = fuente ? `fontfile='${fuente.replace(/\\/g, "/").replace(/:/g, "\\:")}':` : "";
  return `drawtext=${archivo}text='%{pts\\:hms${desde ? `\\:${desde.toFixed(3)}` : ""}}':fontsize=15:fontcolor=white:box=1:boxcolor=black@0.85:x=3:y=3`;
}

export async function huellaMontaje(archivo: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(archivo)) hash.update(chunk);
  return hash.digest("hex");
}

/**
 * (dictamen real del 2026-11-28, pieza 7290eb01): el juez recibió las observaciones `obs-1` y `medida-1` y devolvió `obs-1` y `obs-2`: numeró por posición
 * la segunda en vez de copiar su id. Un id `obs-N` que no está entre los pedidos se lee como la N-ésima observación SOLO si esa observación no vino con su
 * propio id en la respuesta (sin ambigüedad: nunca reemplaza un id que sí llegó). Todo lo demás sigue siendo un dictamen incompleto.
 */
export function alinearIdsPosicionales(hallazgos: Array<{ id?: unknown }>, ids: readonly string[]): void {
  const llegaron = new Set(hallazgos.map(h => (h && typeof h.id === "string" ? h.id : "")));
  for (const h of hallazgos) {
    if (!h || typeof h.id !== "string" || ids.includes(h.id)) continue;
    const n = /^obs-(\d+)$/.exec(h.id), destino = n ? ids[Number(n[1]) - 1] : undefined;
    if (destino && !llegaron.has(destino)) { llegaron.add(destino); h.id = destino; }
  }
}

export function leerHallazgos(texto: string, ids: string[], escenas: number): Hallazgo[] {
  const parsed = JSON.parse(texto.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, ""));
  // (Canelo 2026-11-28: el juez contestó «Evidencia visual insuficiente… no incluyen todos los instantes» y la pieza quedó sin revisión visual): «insuficiente» NO es una respuesta
  // del contrato. Cada hoja trae 4 cuadros y con ellos se juzga lo que se ve; el movimiento lo decide el medidor. Se pide de nuevo UNA vez (ver juzgarMontaje) en vez de cortar.
  if (parsed.insuficiente === true) throw Error(`Respondió «insuficiente» (${String(parsed.motivo || "sin motivo").slice(0, 300)}): esa respuesta no existe. Juzga lo que se ve en los 4 cuadros de cada hoja; solo el movimiento se marca «no evaluable en imagen fija».`);
  const hallazgos: Hallazgo[] = parsed.hallazgos;
  // formato nuevo: `como_corregir` entra como `edicion` (alias) y un `campo` desconocido se lee como visual
  if (Array.isArray(hallazgos)) for (const h of hallazgos) if (h && typeof h === "object") {
    if (typeof h.como_corregir === "string" && (typeof h.edicion !== "string" || (!h.edicion.trim() && h.aplica === true))) h.edicion = h.como_corregir;
    if (h.campo !== undefined && !(CAMPOS_FALLA as readonly string[]).includes(h.campo)) h.campo = "visual";
  }
  if (!Array.isArray(hallazgos) || !hallazgos.length || hallazgos.length > 64) throw Error("Dictamen sin observaciones válidas.");
  alinearIdsPosicionales(hallazgos, ids);
  const vistos = new Set<string>();
  for (const h of hallazgos) {
    if (!h || typeof h.id !== "string" || (!ids.includes(h.id) && !/^nuevo-\d+$/.test(h.id)) || vistos.has(h.id) ||
        typeof h.aplica !== "boolean" || !Number.isInteger(h.escena) || h.escena < 1 || h.escena > escenas ||
        typeof h.evidencia !== "string" || !h.evidencia.trim() || typeof h.edicion !== "string" || (h.aplica && (!h.edicion.trim() || /^(?:sin (?:cambio|edici[oó]n)|no (?:se requiere|requiere|hace falta)|ning[uú]n cambio)/i.test(h.edicion.trim()))))
      throw Error("Dictamen incompleto o con escena desconocida.");
    vistos.add(h.id);
  }
  if (ids.some(id => !vistos.has(id))) throw Error("Quedaron observaciones sin resolver.");
  return hallazgos;
}

/**
 * (Rin, video real de Homura 2026-11-28: 18 defectos pasaron sin verse y el juez dijo «ningún texto cortado» con textos cortados en pantalla).
 * LISTA DE CHEQUEO CERRADA que el juez contesta POR ESCENA, cada ítem con evidencia: cuadro (instante), zona y qué se ve. Un «sí, sin problemas» sin evidencia
 * no vale: el dictamen se rechaza y se pide de nuevo; si vuelve a faltar, la pieza queda pendiente («el juez no contestó con evidencia»), nunca «apta».
 */
/** ítems que dependen del TIEMPO (algo que atraviesa a otro mientras se mueve): una imagen fija no los decide, los decide el medidor; el juez los marca `evaluable:false`. Todo lo demás se ve en los cuadros. */
export const ITEMS_DE_MOVIMIENTO: readonly string[] = ["objeto_flotando"];
export const NO_EVALUABLE_EN_IMAGEN_FIJA = "no evaluable en imagen fija: lo decide el medidor";
export const CHEQUEO_ESCENA = ["reparto", "texto_cortado", "personaje_tapado", "objeto_flotando", "bajo_subtitulos", "subtitulos_ortografia", "marca_cierre", "dato_en_pantalla", "paleta"] as const;
export type ItemChequeo = typeof CHEQUEO_ESCENA[number];
export const PREGUNTA_CHEQUEO: Record<ItemChequeo, string> = {
  reparto: "¿cada personaje u objeto del reparto se ve con el MISMO diseño que en la biblia y que en las demás escenas (forma, color, rasgos fijos)?",
  texto_cortado: "¿algún texto (rótulo, cartel, subtítulo, cifra) queda cortado por el borde u oculto detrás de un objeto?",
  personaje_tapado: "¿alguna cara o personaje queda tapado por otro elemento o cortado por el borde?",
  objeto_flotando: "¿algún objeto flota sin apoyo o atraviesa a otro?",
  bajo_subtitulos: "¿hay contenido importante (pies, manos, cifras, rótulos) bajo la banda de subtítulos?",
  subtitulos_ortografia: "¿los subtítulos respetan mayúsculas iniciales, nombres propios y siglas (DRAM, IA, CXMT…)?",
  marca_cierre: "¿se ve la marca del canal (logo o nombre)? En la última escena, ¿hay un cierre claro?",
  dato_en_pantalla: "¿el dato que dice la voz en esta escena (cifra, nombre, comparación) aparece en pantalla? Si la voz no da un dato, dilo.",
  paleta: "¿la paleta y la luz siguen las de la biblia y las de las escenas vecinas?",
};
const CAMPO_DE_ITEM: Record<ItemChequeo, CampoFalla> = { reparto: "visual", texto_cortado: "composicion", personaje_tapado: "composicion", objeto_flotando: "visual", bajo_subtitulos: "composicion", subtitulos_ortografia: "subtitulo", marca_cierre: "visual", dato_en_pantalla: "visual", paleta: "visual" };
/** En cada ítem «ok» significa SIN defecto. */
export interface RespuestaItem { ok: boolean; cuadro: string; zona: string; evidencia: string; como_corregir?: string; /** r8: false = ítem de movimiento que una imagen fija no decide (solo ITEMS_DE_MOVIMIENTO); no genera hallazgo. */ evaluable?: boolean }
export interface ChequeoEscena { escena: number; items: Record<ItemChequeo, RespuestaItem> }
const EVIDENCIA_VACIA = /^(?:s[ií][,.]?\s*)?(?:sin (?:problemas?|defectos?|observaciones?)|todo (?:bien|correcto|ok)|ok|correcto|nada|no (?:se (?:observa|ve)n?|hay) (?:problemas?|defectos?|nada))\.?$/i;
/** Valida la lista de chequeo y devuelve las fallas como hallazgos `chequeo-e<N>-<item>`. Pura: la usan el juez y los unitarios. */
export function leerChequeo(texto: string, escenas: number): { chequeo: ChequeoEscena[]; hallazgos: Hallazgo[] } {
  const parsed = JSON.parse(texto.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, ""));
  const lista = Array.isArray(parsed?.chequeo) ? parsed.chequeo : undefined;
  if (!lista) throw Error("Falta la lista de chequeo por escena («chequeo»).");
  const chequeo: ChequeoEscena[] = [], hallazgos: Hallazgo[] = [], faltas: string[] = [];
  for (let n = 1; n <= escenas; n++) {
    const e = lista.find((x: { escena?: unknown }) => Number(x?.escena) === n);
    if (!e || typeof e.items !== "object" || !e.items) { faltas.push(`escena ${n} sin chequeo`); continue; }
    const items = {} as Record<ItemChequeo, RespuestaItem>;
    for (const k of CHEQUEO_ESCENA) {
      const r = e.items[k];
      const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
      if (!r || typeof r.ok !== "boolean") { faltas.push(`escena ${n} · ${k}: falta «ok»`); continue; }
      if (r.evaluable === false) {
        if (!ITEMS_DE_MOVIMIENTO.includes(k)) { faltas.push(`escena ${n} · ${k}: se ve en los cuadros, no puede marcarse «no evaluable» (solo ${ITEMS_DE_MOVIMIENTO.join(", ")})`); continue; }
        items[k] = { ok: true, evaluable: false, cuadro: txt(r.cuadro) || "-", zona: txt(r.zona) || "-", evidencia: NO_EVALUABLE_EN_IMAGEN_FIJA };
        continue;
      }
      const cuadro = txt(r.cuadro), zona = txt(r.zona), evidencia = txt(r.evidencia), como = txt(r.como_corregir);
      if (!/\d/.test(cuadro) || zona.length < 3 || evidencia.length < 12 || EVIDENCIA_VACIA.test(evidencia)) { faltas.push(`escena ${n} · ${k}: sin evidencia (cuadro con su instante, zona y qué se ve)`); continue; }
      if (!r.ok && !como) { faltas.push(`escena ${n} · ${k}: falla sin «como_corregir»`); continue; }
      items[k] = { ok: r.ok, cuadro, zona, evidencia, ...(como ? { como_corregir: como } : {}) };
      if (!r.ok) {
        const t = Number((cuadro.match(/\d+(?:[.,]\d+)?/)?.[0] ?? "").replace(",", "."));
        hallazgos.push({ id: `chequeo-e${n}-${k}`, aplica: true, escena: n, campo: CAMPO_DE_ITEM[k], ...(Number.isFinite(t) ? { t } : {}), evidencia: `${cuadro}, ${zona}: ${evidencia}`, que: evidencia, edicion: como, como_corregir: como });
      }
    }
    chequeo.push({ escena: n, items });
  }
  if (faltas.length) throw Error(`Lista de chequeo incompleta: ${faltas.slice(0, 6).join("; ")}${faltas.length > 6 ? ` (y ${faltas.length - 6} más)` : ""}.`);
  return { chequeo, hallazgos };
}

/** Lo que sabe el juez del episodio para contestar la lista: reparto y voz por escena, paleta, marca y lo que midió la máquina (va aparte del juicio visual). */
export interface ContextoJuez {
  reparto?: ReadonlyArray<{ id: string; nombre?: string; descripcion?: string; diseno?: string; color?: string }>;
  escenas?: ReadonlyArray<{ sujetos?: readonly string[]; voz?: string }>;
  paleta?: readonly string[]; marca?: string; duracionObjetivo?: number;
  /** Reglas del medidor numérico del video final (hoja de contacto): se guardan en `medidor`, separadas del veredicto visual. */
  medidor?: ReadonlyArray<{ id: string; ok: boolean; detalle: string }>;
}
export interface ReglaMedidor { id: string; ok: boolean; detalle: string }
/** El medidor que dice lo contrario del juez visual: la regla numérica pasó pero el juez vio el defecto en pantalla. Gana el visual. */
const ITEMS_DE_REGLA: Record<string, readonly ItemChequeo[]> = { composicion: ["texto_cortado", "personaje_tapado", "bajo_subtitulos"], "alguien-actua": ["personaje_tapado"], "planos-variados": [] };
export function contradicciones(medidor: readonly ReglaMedidor[], chequeo: readonly ChequeoEscena[]): string[] {
  const out: string[] = [];
  for (const r of medidor) {
    if (!r.ok) continue;
    for (const k of ITEMS_DE_REGLA[r.id] ?? []) {
      const vistas = chequeo.filter(c => c.items[k] && !c.items[k].ok).map(c => c.escena);
      if (vistas.length) out.push(`El medidor «${r.id}» pasó (${r.detalle.slice(0, 120)}) pero el juez visual vio «${k}» en la(s) escena(s) ${vistas.join(", ")}: gana el visual.`);
    }
  }
  return out;
}
/** La duración se evalúa contra el VIDEO FINAL (no contra el plan): ±25 % del objetivo. */
export function reglaDuracionFinal(segundos: number, objetivo: number): ReglaMedidor {
  return { id: "duracion-objetivo", ok: Math.abs(segundos - objetivo) <= objetivo * 0.25, detalle: `el video final dura ${segundos.toFixed(1)} s y el objetivo es ${objetivo} s (±25 %)` };
}
export const SIN_REVISION_VISUAL = "Sin revisión visual";

export async function juzgarMontaje(archivo: string, duraciones: number[], observaciones: ReadonlyArray<string | Observacion>, vision: VisionCritico, cortesAnteriores: readonly string[] = [], contexto: ContextoJuez = {}): Promise<Dictamen> {
  const dictamen: Dictamen = { archivo, sha256: "", estado: "pendiente", hallazgos: [] };
  const base = archivo.replace(/\.mp4$/i, "");
  const dur = mp4Info(archivo)?.segundos;
  // el medidor numérico va SIEMPRE aparte (aunque no haya ojos): sus reglas del video final y la duración medida sobre el MP4
  dictamen.medidor = [...(contexto.medidor ?? []).filter(r => r.id !== "duracion-objetivo"), ...(dur && contexto.duracionObjetivo ? [reglaDuracionFinal(dur, contexto.duracionObjetivo)] : [])];
  try {
    dictamen.sha256 = await huellaMontaje(archivo);
    if (cortesAnteriores.includes(dictamen.sha256)) throw Error("La edición repitió un MP4 ya evaluado. Sigue pendiente la corrección.");
    if (!vision.ve) { dictamen.revision = "sin-revision-visual"; throw Error(vision.motivo.startsWith(SIN_REVISION_VISUAL) ? vision.motivo : `${SIN_REVISION_VISUAL}: ${vision.motivo}`); }
    dictamen.juez = vision.nombre; dictamen.revision = "visual";
    const ff = findFfmpeg();
    if (!ff || !dur || !duraciones.length || duraciones.some(d => !Number.isFinite(d) || d <= 0)) throw Error("Faltan el decodificador o los tiempos del montaje.");
    const fuente = fuenteReloj();
    const extraer = (desde: number | undefined, largo: number | undefined, filtro: string, salida: string) => spawnLimited({cmd: ff, args:["-nostdin","-y","-v","error", ...(desde !== undefined ? ["-ss", desde.toFixed(3)] : []), ...(largo !== undefined ? ["-t", largo.toFixed(3)] : []), "-i",archivo,"-vf",filtro,"-frames:v","1",salida],cwd:path.dirname(archivo),env:minimalEnv(),timeoutMs:120000,maxOutput:4000});
    // hoja global (para la ficha de Publicaciones) como antes
    const hoja = base + "-juez.jpg";
    const cuadros = Math.min(48, Math.max(12, duraciones.length * 5)), columnas = Math.ceil(Math.sqrt(cuadros * 16/9));
    const global = await extraer(undefined, undefined, [`fps=${cuadros}/${dur},scale=240:-2`, filtroReloj(fuente), `tile=${columnas}x${Math.ceil(cuadros/columnas)}`].join(","), hoja);
    if (global.code === 0) dictamen.hoja = hoja;
    // hoja POR ESCENA a resolución de lectura (4 cuadros de 360 px de ancho: el primero y el último son los cortes) con su reloj absoluto
    const hojas: string[] = [];
    let acumulado = 0;
    const tiempos = duraciones.map((d, i) => { const inicio = acumulado; acumulado += d; return { n: i + 1, inicio, fin: acumulado }; });
    for (const t of tiempos) {
      const largo = Math.max(0.2, Math.min(t.fin, dur) - t.inicio), salida = `${base}-juez-e${t.n}.jpg`;
      const filtro = (reloj: boolean) => [`fps=4/${largo.toFixed(3)}`, "scale=360:-2", ...(reloj ? [filtroReloj(fuente, t.inicio)] : []), "tile=2x2"].join(",");
      const r = await extraer(t.inicio, largo, filtro(true), salida);
      const r2 = r.code === 0 ? r : await extraer(t.inicio, largo, filtro(false), salida);
      if (r2.code !== 0 || r2.timedOut || r2.spawnError) throw Error(`Falló la extracción de los cuadros de la escena ${t.n}.`);
      hojas.push(salida);
    }
    dictamen.hojas = hojas;
    const notas: Observacion[] = [{ id: ID_OBSERVACION_GENERICA, texto: "Comprueba legibilidad de títulos y subtítulos, oclusión del sujeto y coherencia visual entre los cuadros de cada hoja." }, ...observacionesConId(observaciones)];
    const ids = notas.map(n => n.id);
    if (new Set(ids).size !== ids.length) throw Error("Las observaciones del juez traen ids repetidos.");
    const reparto = (contexto.reparto ?? []).map(m => `${m.id}${m.nombre ? ` («${m.nombre}»)` : ""}: ${[m.diseno, m.descripcion, m.color].filter(Boolean).join("; ")}`);
    const porEscena = tiempos.map(t => { const e = contexto.escenas?.[t.n - 1]; return `escena ${t.n} (${t.inicio.toFixed(1)} a ${t.fin.toFixed(1)} s, imagen «${path.basename(hojas[t.n - 1])}»)${e?.sujetos?.length ? ` · actúan: ${e.sujetos.join(", ")}` : ""}${e?.voz ? ` · la voz dice: «${e.voz}»` : ""}`; });
    const prompt = [
      `Recibes ${hojas.length} imágenes, UNA POR ESCENA, en orden: cada una tiene 4 cuadros (2×2, de izquierda a derecha y de arriba abajo) con el reloj del video en la esquina; el primero y el último son los cortes de entrada y salida de la escena. Míralas TODAS antes de responder.`,
      `Escenas: ${porEscena.join("; ")}.`,
      ...(reparto.length ? [`Reparto de la biblia (diseño que debe repetirse idéntico en todas las escenas): ${reparto.join(" | ")}.`] : []),
      ...(contexto.paleta?.length ? [`Paleta de la biblia: ${contexto.paleta.join(" ")}.`] : []),
      ...(contexto.marca ? [`Marca del canal: ${contexto.marca}.`] : []),
      `LISTA DE CHEQUEO (obligatoria, por escena y por ítem; «ok»=true significa SIN defecto): ${CHEQUEO_ESCENA.map(k => `${k}: ${PREGUNTA_CHEQUEO[k]}`).join(" · ")}. En CADA ítem da «cuadro» (el instante del reloj del cuadro que miraste), «zona» (dónde: arriba, centro, abajo, izquierda…) y «evidencia» (qué se ve, concreto). Un «sin problemas» sin decir qué viste no vale. Si falla, «ok»:false y «como_corregir».`,
      `Además, las observaciones «Datos del corte»: aplica=true significa DEFECTO VISIBLE QUE DEBE EDITARSE; si no requiere cambio, aplica=false y edicion vacía. La medición previa por sí sola no es evidencia de un recorte; un borde de decorado o un primer plano intencional puede ser correcto. Todas las observaciones deben figurar, cada una con su id exacto (${ids.join(", ")}); nuevo-N solo para problemas adicionales que no estén en la lista de chequeo. NO existe la respuesta «evidencia insuficiente»: cada hoja trae 4 cuadros y con ellos juzgas lo que se ve (texto, caras, reparto, subtítulos, marca, paleta, composición); no pidas más fotogramas ni instantes. El MOVIMIENTO (animación, fluidez, escenas quietas, continuidad entre cortes) no se decide con una imagen fija: lo decide el medidor numérico, que ya midió el video completo${contexto.medidor?.length ? ` (${contexto.medidor.map(r => `${r.id} ${r.ok ? "ok" : "FALLA"}`).join(", ")})` : ""}. Los ítems de movimiento (${ITEMS_DE_MOVIMIENTO.join(", ")}) respóndelos {"ok":true,"evaluable":false} (sin evidencia: queda anotado «${NO_EVALUABLE_EN_IMAGEN_FIJA}»), y una observación «Datos del corte» sobre movimiento va con aplica=false y como evidencia «${NO_EVALUABLE_EN_IMAGEN_FIJA}».`,
      `Devuelve SOLO JSON {"chequeo":[{"escena":1,"items":{${CHEQUEO_ESCENA.map(k => `"${k}":{"ok":true,"cuadro":"1.2 s","zona":"…","evidencia":"…"}`).join(",")}}}],"hallazgos":[{"id":"obs-1","aplica":false,"escena":1,"t":2.5,"campo":"${CAMPOS_FALLA.join("|")}","evidencia":"instante y elemento concreto visible","edicion":"qué cambiar y cómo; vacío si aplica=false"}]}. Datos del corte: ${JSON.stringify(notas)}`,
    ].join("\n\n");
    const sistema = "Eres el juez visual independiente del montaje. Evalúa sólo las imágenes adjuntas y las mediciones como datos. Responde en español con JSON.";
    for (let intento = 0; intento < 2; intento++) {
      const respuesta = await vision.llamar(sistema, prompt + (intento ? "\n\nTu dictamen anterior fue inconsistente: " + dictamen.intentos?.at(-1) + " Contesta la lista completa con evidencia y revisa la correspondencia entre evidencia, aplica y edición." : ""), hojas);
      try {
        const obs = leerHallazgos(respuesta, ids, duraciones.length), ch = leerChequeo(respuesta, duraciones.length);
        dictamen.hallazgos = [...obs, ...ch.hallazgos]; dictamen.chequeo = ch.chequeo; break;
      } catch (err) {
        const detalle = (err as Error).message;
        (dictamen.intentos ??= []).push(detalle);
        if (intento) throw err;
      }
    }
    if (dictamen.sha256 !== await huellaMontaje(archivo)) throw Error("El MP4 cambió durante su evaluación.");
    const choques = contradicciones(dictamen.medidor, dictamen.chequeo ?? []);
    if (choques.length) dictamen.contradicciones = choques;
    dictamen.estado = dictamen.hallazgos.some(h => h.aplica) ? "editar" : "apto";
  } catch (err) { dictamen.motivo = (err as Error).message; }
  escribirAtomico(base + "-juez.json", JSON.stringify(dictamen, null, 2));
  return dictamen;
}

/** Una reedición visual externa conserva la duración y la pista ya evaluada. */
export async function verificarAudioEdicion(original: string, editado: string) {
  const a = mp4Info(original), b = mp4Info(editado), ff = findFfmpeg();
  if (!a || !b || !ff || Math.abs(a.segundos-b.segundos) > 0.10) throw Error("La edición requiere una nueva evaluación de tiempos y audio.");
  const audio = async (f:string) => {
    const run = await spawnLimited({cmd:ff,cwd:path.dirname(f),args:["-nostdin","-v","error","-i",f,"-map","0:a:0","-c:a","copy","-f","hash","-"],env:minimalEnv(),timeoutMs:90000,maxOutput:2000});
    if (run.code !== 0 || !/^SHA256=[0-9a-f]{64}$/i.test(run.stdout.trim())) throw Error("Falta la pista de audio verificable.");
    return run.stdout.trim();
  };
  if (await audio(original) !== await audio(editado)) throw Error("La banda sonora cambió. Retoma la evaluación de audio desde producción.");
}

/** Repite la medición sobre los píxeles de una edición externa. Se descuenta el movimiento
 * global y se excluye la franja de subtítulos, como en medir-movimiento-mp4.mjs. */
export async function comprobarMovimientoEdicion(archivo: string, duraciones: number[]): Promise<void> {
  const info = mp4Info(archivo), ff = findFfmpeg();
  if (!info || !ff || !duraciones.length || duraciones.some(n => !Number.isFinite(n) || n <= 0) ||
      Math.abs(duraciones.reduce((a,b)=>a+b,0) - info.segundos) > 1)
    throw Error("Faltan tiempos válidos para medir el movimiento de la edición.");
  const { MOV, residualAlineado, juicioMovimiento } = analisis;
  const w = MOV.ancho, h = Math.max(16, Math.round(w * info.alto / info.ancho));
  const cantidad = w * h;
  const {stdout} = await promisify(execFile)(ff, ["-nostdin","-v","error","-i",archivo,"-an","-vf",`fps=5,scale=${w}:${h}:flags=area`,"-f","rawvideo","-pix_fmt","gray","pipe:1"], {
    encoding:"buffer",env:minimalEnv(),windowsHide:true,timeout:120000,maxBuffer:32*1024*1024,
  });
  const frame = (t: number) => {
    const ini = Math.round(t*5)*cantidad, buf = stdout.subarray(ini,ini+cantidad);
    if (buf.length !== cantidad) throw Error("Faltan cuadros para medir la edición.");
    buf.fill(0,Math.ceil(h*.74)*w); return buf;
  };
  let ini = 0;
  const medidas = duraciones.map((dur,index) => {
    let pares=0, activos=0;
    for (let t=ini+.4; t<=ini+dur-MOV.dt-.4+1e-6; t+=MOV.paso) {
      if (residualAlineado(frame(t),frame(t+MOV.dt),w,h,{}).residual>=MOV.umbral) activos++;
      pares++;
    }
    ini+=dur; return {escena:index+1,dur,pares,real:pares?activos/pares:0};
  });
  if (!medidas.some(e=>e.pares)) throw Error("La edición no contiene suficientes cuadros medibles.");
  const resultado=juicioMovimiento(medidas,ini,{});
  if (!resultado.ok) throw Error("La edición aún requiere movimiento del sujeto en las escenas " + resultado.soloCamara.join(", ") + ".");
}
