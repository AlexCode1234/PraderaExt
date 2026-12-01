/**
 * Editor visual de plantillas (estilo n8n): plantilla → flujos → tarjetas en orden.
 * CONTRATO con main.ts (no cambiar firmas): openEditor() pinta dentro de `root` (#editor, pantalla completa),
 * avisa por `on.save(template)` y `on.close()`, y recibe datos frescos por `update()` / el resultado del guardado por `saved()`.
 *
 * Fuente de verdad de tarjetas y campos: src/catalog.ts (CARDS). Aquí no se repite ninguna lista de módulos.
 * Validación final: la misma `validateFlow` que aplica el host al guardar.
 */
import type { Bot, Connection, FlowTemplate, McpServerInfo, Flow, Step, TemplateVar, RunStepRecord, RunRecord, RunEvent, DbConnectionInfo, CodeInterpreterInfo } from "../src/types";
import { validateViews, type TemplateView } from "../src/resultViews";
import { configureViews } from "./resultViewEditor";
import { flowsOf, withFlows } from "../src/types";
import { CARDS, cardOf, newStep, triggerTokens, type CardDef, type Field } from "../src/catalog";
import { SERVICES, type AccountInfo } from "../src/services";
import { validateFlow, validateSteps, callCycle } from "../src/agent/contract";
import { codeHash, isCodeStep, isNodeLang, CODE_LANG_LABEL } from "../src/runner/codeHash";
import { snippetsFor, STARTER } from "../src/codeSnippets";
import * as LZ from "./lienzo";
import * as LO from "./lienzoOps";
import { ramasDe, luegoDe } from "../src/runner/paralelo";
import { opcionesArchivoAudio } from "./audioRecursos";
import { camposAgrupados } from "./camposAgrupados";
import { selectorConexionVoz, selectorNombreVoz, selectorVocesMultiples } from "./voz";

export interface EditorHost { connections: Connection[]; mcp: McpServerInfo[]; templates: FlowTemplate[]; bots: Bot[]; databases?: DbConnectionInfo[]; accounts?: AccountInfo[];
  /** Huellas de código/programa que la persona aprobó en el host (el editor solo las MUESTRA; aprobar es del host). Sin esto no se puede saber el estado. */
  codeApproved?: string[]; interpreters?: Record<string, CodeInterpreterInfo>;
  /** Ejecuciones recientes por bot (las que ya tiene main.ts): de ahí salen las señales de problema sobre las tarjetas. */
  runs?: Record<string, RunRecord[]>;
  /** Bots ejecutándose ahora mismo. */
  running?: string[] }
export interface EditorHandle {
  close(): void;
  update(host: Partial<EditorHost>): void;
  /** Respuesta del host al último guardado: ok o el motivo del rechazo. */
  saved(ok: boolean, error?: string): void;
  /** Resultado de «Probar»: lo que devolvió cada tarjeta del flujo probado. */
  tested(r: { ok: boolean; error?: string; flow?: string; steps: RunStepRecord[] }): void;
  /** Se guardó en una pestaña real de VS Code el código de una tarjeta: actualiza el borrador. */
  codeChanged(flowId: string, stepId: string, code: string): void;
  /** Evento de progreso de un bot (los mismos que recibe main.ts): resalta en vivo la tarjeta en curso. */
  runEvent(e: RunEvent): void;
  readonly dirty: boolean;
}
export interface EditorEvents {
  save(t: FlowTemplate): void;
  close(): void;
  /** Probar el estado actual (sin guardar) del flujo `flowId`, opcionalmente hasta la tarjeta `upTo` y con las entradas de `botId`. */
  test?(t: FlowTemplate, flowId: string, upTo?: string, botId?: string): void;
  /** «Editar en pestaña»: abre el código de la tarjeta como archivo real en VS Code; al guardar vuelve por `codeChanged`. */
  codeEdit?(p: { template: string; flow: string; stepId: string; lang: string; code: string }): void;
  /** «Aprobar…»: el HOST abre su cuadro con el código completo; el editor no puede aprobar nada por su cuenta. */
  codeApprove?(step: Step): void;
  /** Pide al host las ejecuciones recientes de un bot (llegan después por `update({ runs })`). */
  loadRuns?(botId: string): void;
  /** «Actualizar voces» de una conexión ElevenLabs (llegan después por `update({ connections })`). */
  voces?(connId: string): void;
  /** «Ir a Conexiones»: el host cierra el editor (si no hay cambios sin guardar) y abre Tools y MCP. */
  abrirConexiones?(): void;
  /** Zoom y desplazamiento del lienzo por plantilla y flujo: viven en el estado del webview, no dentro de la plantilla. */
  view?: { get(key: string): unknown; set(key: string, v: unknown): void };
}

// ================================================================ utilidades
type Rec = Record<string, unknown>;
const R = (s: Step) => s as unknown as Rec;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const oneLine = (s: string, max = 90) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > max ? t.slice(0, max - 1) + "…" : t; };
const cssq = (s: string) => CSS.escape(s);

function getK(o: Rec, key: string): unknown {
  return key.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Rec)[k] : undefined), o);
}
function setK(o: Rec, key: string, v: unknown) {
  const ks = key.split("."); let cur = o;
  for (const k of ks.slice(0, -1)) { if (!cur[k] || typeof cur[k] !== "object") cur[k] = {}; cur = cur[k] as Rec; }
  const last = ks[ks.length - 1];
  if (v === undefined) delete cur[last]; else cur[last] = v;
}
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach(x => strings(x, out));
  else if (v && typeof v === "object") { const o = v as Rec; for (const [k, x] of Object.entries(o)) if (!(k === "code" && o.kind === "code")) strings(x, out); }   // el texto de un código NO se interpola: lo que diga adentro no es una referencia
  return out;
}
function mapStrings(v: unknown, fn: (s: string) => string): unknown {
  if (typeof v === "string") return fn(v);
  if (Array.isArray(v)) return v.map(x => mapStrings(x, fn));
  if (v && typeof v === "object") { const o: Rec = {}, src = v as Rec; for (const [k, x] of Object.entries(src)) o[k] = k === "code" && src.kind === "code" ? x : mapStrings(x, fn); return o; }
  return v;
}
const isEmpty = (v: unknown) => v == null || (typeof v === "string" && !v.trim());
const slug = (s: string) => fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "plantilla";
const VAR_RE = /\{\{\s*vars\.(\w+)/g, STEP_RE = /\{\{\s*steps\.(\w+)/g;
const matchAll = (re: RegExp, ss: string[]) => [...new Set(ss.flatMap(s => [...s.matchAll(re)].map(m => m[1])))];

// ================================================================ datos de prueba
/** Salida de una tarjeta probada: JSON si se puede, si no texto. */
const parsed = new WeakMap<RunStepRecord, unknown>();
function dataOf(rec: RunStepRecord): unknown {
  if (rec.output == null) return undefined;
  if (parsed.has(rec)) return parsed.get(rec);
  let v: unknown = rec.output; try { v = JSON.parse(rec.output); } catch { /* texto */ }
  parsed.set(rec, v); return v;
}
const fmtN = (n: number) => n.toLocaleString("es-CL");
function fmtVal(v: unknown, max = 70): string {
  if (v === null || v === undefined || v === "") return "(vacío)";
  if (typeof v === "string") return oneLine(v, max);
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (typeof v === "number") return fmtN(v);
  return oneLine(JSON.stringify(v), max);
}
function dataSummary(rec: RunStepRecord): string {
  if (rec.skipped) return "no se ejecutó (escribe o envía)";
  if (rec.status === "error") return "error: " + oneLine(rec.error ?? "sin detalle", 60);
  const d = dataOf(rec);
  if (d === undefined) return "listo";
  if (Array.isArray(d)) return `${fmtN(d.length)} ${d.length === 1 ? "fila" : "filas"}`;
  if (d && typeof d === "object") { const k = Object.keys(d).length; return `${k} ${k === 1 ? "campo" : "campos"}`; }
  if (typeof d === "string") return d.length > 70 ? `texto de ${fmtN(d.length)} caracteres` : oneLine(d, 60) || "texto vacío";
  return fmtVal(d);
}
const okKey = (k: string) => /^[^\s.{}]+$/.test(k);
/** Rutas a los valores de un dato (hasta 3 niveles): [["0","nombre"], valor]… */
function leaves(v: unknown, path: string[] = [], depth = 0, out: Array<[string[], unknown]> = []): Array<[string[], unknown]> {
  if (out.length > 60) return out;
  if (Array.isArray(v)) {
    if (path.length) out.push([[...path, "length"], v.length]);
    if (v.length && depth < 3) leaves(v[0], [...path, "0"], depth + 1, out);
    else if (!path.length) out.push([path, v]);
  } else if (v && typeof v === "object" && depth < 3) {
    for (const [k, x] of Object.entries(v).slice(0, 30)) if (okKey(k)) leaves(x, [...path, k], depth + 1, out);
  } else if (path.length) out.push([path, v]);
  return out;
}
const pathLabel = (p: string[]) => p.map(x => (x === "0" ? "primer elemento" : x === "length" ? "cantidad" : /^\d+$/.test(x) ? `elemento ${+x + 1}` : x)).join(" › ");
/** Columnas reales de una lista de objetos. */
function columnsOf(d: unknown): string[] {
  if (!Array.isArray(d)) return [];
  const cols: string[] = [];
  for (const row of d.slice(0, 20)) if (row && typeof row === "object" && !Array.isArray(row)) for (const k of Object.keys(row)) if (!cols.includes(k) && okKey(k)) cols.push(k);
  return cols.slice(0, 14);
}

// ================================================================ ciclos «Por cada fila … Fin del ciclo»
const opOf = (x: Step) => (x.kind === "logic" ? String((x as unknown as Rec).op ?? "") : "");
const isLoopOp = (x: Step) => opOf(x) === "each" || opOf(x) === "endEach";
interface LoopPair { s: number; e: number; depth: number }
/** Misma regla que matchEnd del motor: cada «Fin del ciclo» cierra el «Por cada fila» abierto más reciente. */
function loopInfo(steps: Step[]) {
  const stack: number[] = [], pairs: LoopPair[] = [], orphanEnds: number[] = [];
  steps.forEach((x, i) => {
    const op = opOf(x);
    if (op === "each") stack.push(i);
    else if (op === "endEach") { if (stack.length) pairs.push({ s: stack.pop()!, e: i, depth: stack.length }); else orphanEnds.push(i); }
  });
  return { pairs: pairs.sort((a, b) => a.s - b.s), openStarts: stack.slice(), orphanEnds };
}
/** Ciclos que contienen la posición i (cuerpo o su fin), del más externo al más interno. */
const loopsAround = (pairs: LoopPair[], i: number) => pairs.filter(p => p.s < i && i <= p.e).sort((a, b) => a.depth - b.depth);
const rowName = (each: Step) => { const sa = (each as unknown as Rec).saveAs; return typeof sa === "string" && /^\w+$/.test(sa) ? sa : "fila"; };
/** Sinónimos para el buscador de la paleta. */
const SYN: Record<string, string> = {
  db: "sql base de datos tabla postgres mysql sqlite registros", table: "tabla registros base", each: "bucle for ciclo repetir loop recorrer cada",
  endEach: "bucle for ciclo fin cerrar juntar", articles: "noticias rss blog articulos", image: "imagen foto dibujo ilustracion", video: "video reel clip mp4 animacion tiktok shorts renderizar pelicula musica audio sonido", voice: "voz hablar narrar narracion audio leer locucion tts texto a voz sonido", eleven: "elevenlabs eleven voz efecto sonido musica transcribir audio texto a voz sfx", sound: "sonido libre buscar efecto musica openverse creative commons licencia creditos atribucion descargar audio", listen: "escuchar oido audio medir tempo bpm ritmo golpes compas cortes espectrograma onda silencios sincronia planos transcribir efectos colocar volumen", kb: "conocimiento documentos pdf word excel carpeta biblioteca manuales contratos rag ingestar ingesta buscar preguntar consultar trozos", linkedin: "linkedin publicar red social post",
  pick: "elegir azar aleatorio una", split: "separar texto lista comas",
  switch: "switch casos segun valor ramas caminos router enrutar varias salidas", call: "subflujo sub flujo llamar reutilizar otro flujo funcion", return: "devolver retornar resultado salir terminar", approve: "aprobar aprobacion confirmar esperar humano revisar autorizar permiso",
  sort: "ordenar orden mayor menor alfabetico ranking", unique: "duplicados repetidos unicos distintos", limit: "primeras ultimas top tope cortar", fields: "columnas campos renombrar quitar calcular mapear", merge: "unir juntar cruzar combinar buscarv lookup join concatenar", date: "fecha hora dias ayer manana hoy calendario plazo vencimiento",
  "telegram.send": "telegram mensaje aviso bot chat notificar", "telegram.file": "telegram archivo foto imagen enviar bot", telegram: "telegram bot mensaje escribir chat comando botfather", "slack.send": "slack mensaje canal aviso equipo", "discord.send": "discord mensaje canal aviso servidor",
  "sheets.read": "google sheets hojas planilla excel leer filas drive", "sheets.append": "google sheets hojas planilla excel agregar registrar fila anotar", "sheets.update": "google sheets hojas planilla excel actualizar cambiar fila buscar",
  "drive.list": "google drive carpeta archivos listar nube", "drive.download": "google drive descargar bajar archivo nube", "drive.upload": "google drive subir archivo respaldo nube", "notion.read": "notion base datos leer filas tabla", "notion.create": "notion base datos crear pagina fila agregar",
  "github.issues": "github issues pull requests pr repositorio listar", "github.create": "github crear issue problema tarea repositorio", "github.comment": "github comentar issue pr repositorio", "s3.upload": "s3 r2 minio bucket subir archivo respaldo nube aws cloudflare", "s3.download": "s3 r2 minio bucket descargar archivo nube aws cloudflare", "s3.list": "s3 r2 minio bucket listar objetos archivos nube aws cloudflare",
  conn: "conector cuenta servicio externo integracion", browser: "navegador browser chrome panel sesion login pagina javascript scraping leer cargar dinamica soporte admin",
  code: "codigo script javascript js typescript ts python powershell bash cmd programar scriptear funcion calcular rut formula", program: "programa ejecutar comando exe git ffmpeg proceso terminal consola cli",
  cutout: "recortar fondo alfa transparencia comfyui birefnet",
  localvideo: "video local animar imagen clip movimiento wan sd gpu sin nube mp4 imagen a video", localimage: "imagen local foto dibujo ilustracion generar ia flux stable diffusion sd gpu sin nube fondo", var: "variable guardar recordar contador persistir estado ultimo visto memoria valor", convert: "convertir csv json xml yaml cartola planilla transformar datos sii dte formato", zip: "zip comprimir descomprimir rar respaldo backup archivo carpeta extraer", crypto: "cifrar descifrar cifrado hash sha256 hmac firma base64 aes clave webhook seguridad md5",
  webhook: "webhook http post api recibir datos n8n zapier integracion", rss: "rss noticias blog feed nueva entrada", error: "error falla fallo problema aviso",
};
const synOf = (c: CardDef) => [SYN[c.kind] ?? "", SYN[c.op ?? ""] ?? ""].join(" ");

// ================================================================ íconos (16x16, trazo)
const P = (d: string) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
const IC = {
  bolt: P('<path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z"/>'),
  folder: P('<path d="M1.8 4.2a1 1 0 0 1 1-1h3.3l1.4 1.6h5.7a1 1 0 0 1 1 1v6.6a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1z"/>'),
  grid: P('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 6.2h12M2 9.8h12M6.5 2.5v11"/>'),
  doc: P('<path d="M4 1.8h5.2L12.5 5v9.2H4z"/><path d="M9 1.8V5h3.5M6 8h4.5M6 10.5h4.5"/>'),
  globe: P('<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12"/>'),
  plug: P('<path d="M6 2v3M10 2v3M4.5 5h7v2.5a3.5 3.5 0 0 1-7 0zM8 11v3"/>'),
  mail: P('<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="m2.5 4.5 5.5 4.2 5.5-4.2"/>'),
  spark: P('<path d="M8 1.8 9.4 6.6 14.2 8 9.4 9.4 8 14.2 6.6 9.4 1.8 8 6.6 6.6z"/>'),
  chat: P('<path d="M3 4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8l-3 2.5V10a2 2 0 0 1-2-2z"/>'),
  branch: P('<circle cx="4" cy="3.5" r="1.5"/><circle cx="4" cy="12.5" r="1.5"/><circle cx="12" cy="6" r="1.5"/><path d="M4 5v6M12 7.5c0 2.5-4 2-6.5 4"/>'),
  funnel: P('<path d="M2 3h12l-4.5 5.5V13l-3-1.5V8.5z"/>'),
  sigma: P('<path d="M12 3H4l4.5 5L4 13h8"/>'),
  clock: P('<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>'),
  pencil: P('<path d="M3 13l2.5-.5L13 5l-2-2-7.5 7.5z"/>'),
  db: P('<ellipse cx="8" cy="3.8" rx="5" ry="1.8"/><path d="M3 3.8v8.4c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V3.8M3 8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8"/>'),
  bell: P('<path d="M4 11V7a4 4 0 0 1 8 0v4l1.2 1.5H2.8zM6.5 14a1.6 1.6 0 0 0 3 0"/>'),
  puzzle: P('<path d="M3 5h3a1.5 1.5 0 1 1 3 0h3v3a1.5 1.5 0 1 1 0 3v3H3z"/>'),
  undo: P('<path d="M5 4 2 7l3 3"/><path d="M2.5 7H10a3.5 3.5 0 0 1 0 7H7"/>'),
  redo: P('<path d="m11 4 3 3-3 3"/><path d="M13.5 7H6a3.5 3.5 0 0 0 0 7h3"/>'),
  left: P('<path d="M10 3 5 8l5 5"/>'), right: P('<path d="m6 3 5 5-5 5"/>'),
  copy: P('<rect x="5" y="5" width="8.5" height="8.5" rx="1.5"/><path d="M3 10.5V3.5A1 1 0 0 1 4 2.5h7"/>'),
  trash: P('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9"/>'),
  plus: P('<path d="M8 3v10M3 8h10"/>'), x: P('<path d="M4 4l8 8M12 4l-8 8"/>'),
  search: P('<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>'),
  warn: P('<path d="M8 2 14.5 13.5h-13z"/><path d="M8 6.5v3.2M8 11.6v.1"/>'),
  ok: P('<path d="m3 8.5 3 3 7-7"/>'),
  cards: P('<rect x="2" y="2.5" width="5" height="5" rx="1"/><rect x="9" y="2.5" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><path d="M11.5 9.5v4M9.5 11.5h4"/>'),
  stop: P('<rect x="4" y="4" width="8" height="8" rx="1.5"/>'),
  key: P('<circle cx="5.5" cy="10.5" r="3"/><path d="m7.6 8.4 5.4-5.4M11 5l1.5 1.5"/>'),
  edit: P('<path d="M3 13l2.5-.5L13 5l-2-2-7.5 7.5z"/>'),
  play: P('<path d="M5 3.5v9l7.5-4.5z"/>'),
  loop: P('<path d="M12.5 6.5A4.8 4.8 0 0 0 3.6 5M3.5 9.5a4.8 4.8 0 0 0 8.9 1.5"/><path d="M3.3 2.5v2.8h2.8M12.7 13.5v-2.8H9.9"/>'),
  image: P('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="5.8" cy="6.2" r="1.2"/><path d="m2.5 12 3.8-3.8 2.7 2.7 1.8-1.8 2.7 2.7"/>'),
  video: P('<rect x="1.8" y="3.5" width="9" height="9" rx="1.5"/><path d="m10.8 7 3.4-2v6l-3.4-2z"/>'),
  voice: P('<rect x="6" y="1.8" width="4" height="7.4" rx="2"/><path d="M3.6 7.6a4.4 4.4 0 0 0 8.8 0M8 12v2.2M5.8 14.2h4.4"/>'),
  book: P('<path d="M8 4.2C6.6 3.2 4.6 2.8 2.2 3v9c2.4-.2 4.4.2 5.8 1.2 1.4-1 3.4-1.4 5.8-1.2V3c-2.4-.2-4.4.2-5.8 1.2zM8 4.2v9"/>'),
  news: P('<path d="M2.5 3.5h9v9.5h-8a1 1 0 0 1-1-1zM11.5 6h2v6a1 1 0 0 1-2 0"/><path d="M4.5 6h5M4.5 8.5h5M4.5 11h3"/>'),
  shuffle: P('<path d="M2 4.5h2.5l6 7H14M2 11.5h2.5l1.8-2.1M8.7 6.6l1.8-2.1H14M12 2.5l2 2-2 2M12 9.5l2 2-2 2"/>'),
  scissors: P('<circle cx="4.5" cy="4.5" r="1.8"/><circle cx="4.5" cy="11.5" r="1.8"/><path d="M6 5.5 13.5 12M6 10.5 13.5 4"/>'),
  share: P('<circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="3.8" r="1.8"/><circle cx="12" cy="12.2" r="1.8"/><path d="m5.6 7.1 4.8-2.4M5.6 8.9l4.8 2.4"/>'),
  skip: P('<path d="M3.5 3.5l9 9M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2"/>'),
  code: P('<path d="m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3l-2 10"/>'),
  grip: P('<circle cx="6" cy="4" r=".9"/><circle cx="10" cy="4" r=".9"/><circle cx="6" cy="8" r=".9"/><circle cx="10" cy="8" r=".9"/><circle cx="6" cy="12" r=".9"/><circle cx="10" cy="12" r=".9"/>'),
  zin: P('<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3M5 7h4M7 5v4"/>'), zout: P('<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3M5 7h4"/>'),
  fit: P('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'),
  tidy: P('<rect x="2" y="2" width="5" height="3.5" rx="1"/><rect x="9" y="6.2" width="5" height="3.5" rx="1"/><rect x="2" y="10.5" width="5" height="3.5" rx="1"/><path d="M7 3.8h1.5v4.4M7 12.2h1.5V8.2"/>'),
  flat: P('<rect x="1.8" y="5.5" width="3.6" height="5" rx="1"/><rect x="6.2" y="5.5" width="3.6" height="5" rx="1"/><path d="M11 8h3M12.7 6.3 14.4 8l-1.7 1.7"/>'),
  eye: P('<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/>'),
};
function iconOf(card: CardDef | undefined): string {
  if (!card) return IC.puzzle;
  const op = card.op ?? "";
  switch (card.kind) {
    case "trigger": return IC.bolt;
    case "fs": return IC.folder;
    case "db": return IC.db;
    case "image": return IC.image;
    case "video": return IC.video;
    case "voice": return IC.voice;
    case "eleven": return IC.voice;
    case "webtoon": return IC.image;
    case "sound": return IC.search;
    case "listen": return IC.voice;
    case "director": return IC.video;
    case "kb": return op === "search" ? IC.search : op === "ask" ? IC.chat : IC.book;
    case "conn": { const sv = op.split(".")[0]; return sv === "telegram" || sv === "slack" || sv === "discord" ? IC.chat : sv === "sheets" ? IC.grid : sv === "drive" ? IC.folder : sv === "notion" ? IC.doc : sv === "github" ? IC.branch : sv === "s3" ? IC.db : IC.plug; }
    case "excel": return IC.grid;
    case "pdf": case "word": return IC.doc;
    case "web": return op === "articles" ? IC.news : IC.globe;
    case "http": return IC.plug;
    case "browser": return IC.globe;
    case "email": return IC.mail;
    case "ai": return IC.spark;
    case "llm": return IC.chat;
    case "table": return IC.db;
    case "notify": return op === "email" ? IC.mail : op === "linkedin" ? IC.share : IC.bell;
    case "mcp": return IC.puzzle;
    case "code": case "program": return IC.code;
    case "cutout":
    case "localimage": return IC.image;
    case "localvideo": return IC.video;
    case "var": return IC.db;
    case "convert": return IC.shuffle;
    case "zip": return IC.folder;
    case "crypto": return IC.plug;
    case "logic": return op === "each" || op === "endEach" ? IC.loop : op === "pick" ? IC.shuffle : op === "split" ? IC.scissors : op === "if" ? IC.branch : op === "filter" ? IC.funnel : op === "aggregate" ? IC.sigma : op === "wait" || op === "date" ? IC.clock : op === "switch" || op === "approve" ? IC.branch : op === "call" || op === "return" ? IC.play : op === "sort" || op === "unique" || op === "limit" || op === "fields" || op === "merge" ? IC.funnel : IC.pencil;
  }
  return IC.puzzle;
}
const GKEY: Record<string, string> = { "Disparadores": "trig", "Archivos y documentos": "docs", "Web y correo": "web", "Bases de datos": "db", "Inteligencia": "ia", "Conocimiento": "kb", "Ciclos": "loop", "Control": "loop", "Datos y lógica": "data", "Avisos": "avisos", "Conectores": "conn", "Código": "mcp", "Herramientas MCP": "mcp" };
const gcls = (c?: CardDef) => "g-" + (GKEY[c?.group ?? ""] ?? "mcp");
const GROUPS = [...new Set(CARDS.map(c => c.group))];

// ================================================================ horario
const CRON_PRESETS: Array<[string, string]> = [
  ["*/5 * * * *", "Cada 5 minutos"], ["*/15 * * * *", "Cada 15 minutos"], ["*/30 * * * *", "Cada 30 minutos"],
  ["0 * * * *", "Cada hora"], ["0 */2 * * *", "Cada 2 horas"], ["0 9 * * *", "Todos los días a las 09:00"],
  ["0 9 * * 1-5", "De lunes a viernes a las 09:00"], ["0 9 * * 1", "Los lunes a las 09:00"],
];
const cronLabel = (c: string) => CRON_PRESETS.find(p => p[0] === c.trim())?.[1] ?? (c.trim() ? `Horario «${c.trim()}»` : "Sin horario");
const cronOk = (c: string) => c.trim().split(/\s+/).length === 5;

const ANIMS: Array<[string, string]> = [["walk", "Caminar (buscar, navegar)"], ["work", "Trabajar (procesar, escribir)"], ["celebrate", "Celebrar"], ["wave", "Saludar (avisar)"], ["sleep", "Dormir (nada que hacer)"]];

// ================================================================ modelo del editor
interface VarRow { uid: string; name: string; description: string; def: string; secret: boolean; /** 0.24.1: lo demás de la entrada (required, sitio, tipo, etiqueta, grupo…): el editor no lo edita pero NO lo pierde al guardar. */ extra?: Partial<TemplateVar> }
interface Doc { views?: TemplateView[]; name: string; description: string; vars: VarRow[]; flows: Flow[]; onError?: string }   // onError = id del flujo de error de la plantilla
interface Problem { sev: "grave" | "aviso"; msg: string; flow?: number; step?: string; key?: string; varUid?: string; head?: boolean; fix?: { label: string; run(): void } }
type Drag = { card: CardDef } | { from: number };
type Division = { dividir: string; salida: string; primera?: Step };
type Pop = { type: "ins"; key: string; anchor: HTMLElement; sql?: "param" | "literal" } | { type: "pick"; at: number; anchor: HTMLElement; /** manija «+» del lienzo (delante/detrás/arriba/abajo) o «Agregar rama» del formulario de un paralelo */ accion?: LO.Accion | Division | { rama: string } };

const MANUAL = CARDS.find(c => c.kind === "trigger" && c.op === "manual")!;
type Out = { label: string; to: string | null | undefined; kind: "yes" | "no" | "go" };
/** Salidas de una tarjeta que reparte el flujo («Según el valor», «Esperar aprobación»). to: undefined = la tarjeta siguiente, null = termina. */
function outsOf(s: Step): Out[] | null {
  const r = R(s);
  if (s.kind !== "logic") return null;
  const norm = (v: unknown) => (typeof v === "string" && v ? v : v === null ? null : undefined);
  if (r.op === "switch") return [...(Array.isArray(r.cases) ? r.cases as Rec[] : []).map((c, k): Out => ({ label: String(c?.label || `Caso ${k + 1}`), to: norm(c?.to), kind: "go" })), { label: "Si no", to: norm(r.default), kind: "no" }];
  if (r.op === "approve") return [{ label: "Aprobada", to: norm(r.then), kind: "yes" }, { label: "Rechazada", to: typeof r.else === "string" && r.else ? r.else : null, kind: "no" }];
  return null;
}
const HOWS: Array<[string, string]> = [["contains", "contiene"], ["==", "es igual a"], ["!=", "es distinto de"], [">", "es mayor que"], [">=", "es mayor o igual que"], ["<", "es menor que"], ["<=", "es menor o igual que"]];
const caseHow = (c: Rec) => (c.contains !== undefined ? "contains" : typeof c.cmp === "string" && c.cmp ? c.cmp : "==");
const caseVal = (c: Rec) => { const v = c.contains !== undefined ? c.contains : c.cmp ? c.value : c.equals; return v == null ? "" : typeof v === "string" ? v : JSON.stringify(v); };
function setCase(c: Rec, how: string, val: string) { delete c.contains; delete c.equals; delete c.cmp; delete c.value; if (how === "contains") c.contains = val; else if (how === "==") c.equals = val; else { c.cmp = how; c.value = val; } }
const W = 224, G = 78, PAD = 56, NODE_H = 142, LANE = 26;
/** Zoom y desplazamiento por plantilla y flujo; sobreviven a cerrar y abrir el editor (y main.ts los guarda además en el estado del webview). */
const views = new Map<string, LZ.Vista & { dir?: "v" | "h" }>();
const nodeX = (i: number) => PAD + i * (W + G);

export function openEditor(root: HTMLElement, template: FlowTemplate | null, host0: EditorHost, on: EditorEvents): EditorHandle {
  let host: EditorHost = { ...host0 };
  let base: FlowTemplate | null = template ? structuredClone(template) : null;
  let uidN = 0;
  const uid = () => "v" + (++uidN);
  const docFrom = (t: FlowTemplate): Doc => ({
    name: t.name ?? "", description: t.description ?? "",
    vars: Object.entries(t.vars ?? {}).map(([k, v]) => { const { description: _d, default: _f, secret: _s, ...extra } = v; return { uid: uid(), name: k, description: v.description ?? "", def: v.default ?? "", secret: !!v.secret, ...(Object.keys(extra).length ? { extra } : {}) }; }),
    flows: structuredClone(flowsOf(t)), ...(t.views?.length ? { views: structuredClone(t.views) } : {}), onError: t.onError?.flow ?? "",
  });
  let doc: Doc = template ? docFrom(template)
    : { name: "Nueva plantilla", description: "", vars: [], flows: [{ id: "principal", name: "Flujo principal", steps: [newStep(MANUAL, "t")] }] };
  let savedSnap = JSON.stringify(doc);

  // ---- estado de la interfaz
  let fi = 0;                                   // flujo activo
  let view: "flow" | "vars" = "flow";
  let sel: string | null = null;                // tarjeta seleccionada
  let formOpen = false;
  const palKey = `paleta|${template?.id ?? "nueva"}`;
  const palSaved = on.view?.get(palKey);
  let palOpen = typeof palSaved === "boolean" ? palSaved : window.innerWidth > 940;
  let probsOpen = false;
  let closeAsk: null | "dirty" | "clean" = null;
  let banner: string | null = null;            // error del host al guardar
  let renaming: number | null = null, delAsk: number | null = null;
  let pending: FlowTemplate | null = null, closeAfterSave = false;
  let pop: Pop | null = null;
  let palQuery = "";
  let statusMsg = "", statusUndo = false, statusTimer = 0;
  let justDragged = false, cancelDrag: (() => void) | null = null;
  let problems: Problem[] = [];
  const cronCustom = new Set<string>();         // tarjetas con el horario en modo "personalizado"
  const modelCustom = new Set<string>();        // tarjetas con el modelo en modo «escribir otro»
  const fieldSections = new Map<string, Record<string, boolean>>();
  const vozCustom = new Set<string>();          // tarjetas con el id de la voz ElevenLabs en modo «escribir»
  const drafts = new Map<string, string>();     // textos JSON inválidos en edición: flowId|stepId|key
  const undoStack: string[] = [], redoStack: string[] = [];
  let lastSnapKey = "", lastSnapAt = 0, closed = false;
  let lastCaret: { key: string; a: number; b: number; stepId: string; flowId: string } | null = null;
  // ---- pruebas: lo que devolvió cada tarjeta, por flujo (se pierde al cerrar)
  /** recs: por tarjeta, una entrada por vuelta (las de un ciclo llegan repetidas). */
  interface TestRun { ok: boolean; error?: string; upTo?: string; recs: Map<string, RunStepRecord[]>; sigs: Map<string, string> }
  const turnSel = new Map<string, number>();     // vuelta elegida en «Datos» por tarjeta
  let loopAsk: { eachId: string; endId: string; from: string } | null = null;
  const tests = new Map<string, TestRun>();
  let testing: { flowId: string; sigs: Map<string, string>; upTo?: string } | null = null;
  let testBot = "", formTab: "cfg" | "data" = "cfg", testBoxHtml = "";
  let NH = NODE_H;
  // ---- lienzo libre (0.20): posiciones `pos` de las tarjetas, zoom, desplazamiento, selección múltiple y señales de las ejecuciones
  const msel = new Set<string>();                 // selección múltiple (Shift+clic o marco): se mueven juntas
  let lzDir: "v" | "h" = "v";                      // dirección con que «Ordenar» y las tarjetas nuevas acomodan el flujo
  let P: LZ.Pos[] = [], freeNow = false, worldW = 0, worldH = 0;   // posiciones pintadas (índice = tarjeta) y tamaño del lienzo
  let VW: LZ.Vista = { z: 1, sx: 0, sy: 0 }, viewFlow = "", viewTimer = 0, spaceDown = false;
  let runBot = "", runPick = "";                   // de qué bot y de qué ejecución se pintan las señales ("" = la más reciente de todos)
  const live = new Map<string, string>();         // bots ejecutando ESTA plantilla → id de la tarjeta en curso ("" = aún no se sabe)
  /** Bot → tarjetas en curso AHORA (id → rama): con un «En paralelo» corren varias a la vez y todas se ven activas. */
  const activas = new Map<string, Map<string, string>>();
  let curIns = new Map<string, LZ.Insignia>();

  const flow = () => doc.flows[fi];
  const stepIdx = (id: string | null | undefined) => (id ? flow().steps.findIndex(s => s.id === id) : -1);
  const dk = (stepId: string, key: string) => `${flow().id}|${stepId}|${key}`;
  const isDirty = () => JSON.stringify(doc) !== savedSnap;

  // ---- deshacer
  function snap(key = "") {
    const now = Date.now();
    if (key && key === lastSnapKey && now - lastSnapAt < 1500) { lastSnapAt = now; return; }
    undoStack.push(JSON.stringify(doc)); if (undoStack.length > 120) undoStack.shift();
    redoStack.length = 0; lastSnapKey = key; lastSnapAt = now;
  }
  function restore(from: string[], to: string[], label: string) {
    const s = from.pop(); if (!s) return;
    to.push(JSON.stringify(doc)); doc = JSON.parse(s); drafts.clear(); lastSnapKey = "";
    fi = Math.min(fi, doc.flows.length - 1);
    if (stepIdx(sel) < 0) { sel = null; formOpen = false; }
    status(label); render();
  }
  const undo = () => (undoStack.length ? restore(undoStack, redoStack, "Deshecho") : status("No hay nada que deshacer"));
  const redo = () => (redoStack.length ? restore(redoStack, undoStack, "Rehecho") : undefined);

  function status(msg: string, canUndo = false) {
    statusMsg = msg; statusUndo = canUndo; clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => { statusMsg = ""; statusUndo = false; renderStatus(); }, canUndo ? 9000 : 4000);
    renderStatus();
  }

  // ================================================================ esqueleto
  root.hidden = false;
  root.classList.add("ed-root");
  root.innerHTML = `
<div class="ed" role="application" aria-roledescription="editor de plantillas">
  <header class="ed-head">
    <div class="ed-titles">
      <input class="name ed-name" data-h="name" aria-label="Nombre de la plantilla" maxlength="80">
      <input class="ed-desc" data-h="desc" aria-label="Descripción de la plantilla" placeholder="Describe en una frase qué hace esta plantilla" maxlength="240">
    </div>
    <div class="ed-status" aria-live="polite"></div>
    <div class="ed-hacts">
      <button class="btn icon" data-act="undo" aria-label="Deshacer (Ctrl+Z)" title="Deshacer (Ctrl+Z)">${IC.undo}</button>
      <button class="btn icon" data-act="redo" aria-label="Rehacer (Ctrl+Y)" title="Rehacer (Ctrl+Y)">${IC.redo}</button>
      <button class="btn ed-pbtn" data-act="probs" aria-expanded="false"></button>
      <span class="ed-testbox"></span>
      <button class="btn" data-act="views">Vistas</button>
      <button class="btn pri" data-act="save" title="Guardar (Ctrl+S)">${IC.ok}Guardar</button>
      <button class="btn" data-act="close">Cerrar</button>
    </div>
  </header>
  <dialog class="rv-dialog rv-editor card" aria-labelledby="viewEditorTitle"></dialog>
  <div class="ed-banner" hidden role="alert"></div>
  <nav class="ed-tabs" aria-label="Flujos de la plantilla"></nav>
  <div class="ed-body">
    <aside class="ed-pal" aria-label="Tarjetas disponibles"></aside>
    <main class="ed-main">
      <div class="ed-errbar" hidden></div>
      <div class="ed-runbar" hidden aria-live="polite"></div>
      <div class="ed-canvas">
        <div class="ed-lz" role="toolbar" aria-label="Lienzo: zoom y orden visual de las tarjetas"></div>
        <div class="ed-scroll" role="region" tabindex="-1"><div class="ed-sizer"><div class="ed-stage"></div></div></div>
        <div class="ed-mm" hidden aria-hidden="true"></div>
      </div>
      <section class="ed-vars" hidden aria-label="Entradas de la plantilla"></section>
      <section class="ed-plist" hidden aria-label="Problemas"></section>
    </main>
    <aside class="ed-form" hidden aria-label="Configurar tarjeta"></aside>
  </div>
</div>`;
  const $ = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  /** Todos los listeners cuelgan de este controlador: #editor se reusa entre aperturas y no deben quedar vivos. */
  const life = new AbortController();
  const listen = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts: AddEventListenerOptions = {}) =>
    el.addEventListener(type, fn as EventListener, { ...opts, signal: life.signal });
  const edEl = $(".ed"), headStatus = $(".ed-status"), bannerEl = $(".ed-banner"), tabsEl = $(".ed-tabs"), errBarEl = $(".ed-errbar");
  const palEl = $(".ed-pal"), scrollEl = $(".ed-scroll"), stageEl = $(".ed-stage"), varsEl = $(".ed-vars"), plistEl = $(".ed-plist"), formEl = $(".ed-form");
  const nameIn = $<HTMLInputElement>(".ed-name"), descIn = $<HTMLInputElement>(".ed-desc");
  const canvasEl = $(".ed-canvas"), sizerEl = $(".ed-sizer"), lzEl = $(".ed-lz"), mmEl = $(".ed-mm"), runbarEl = $(".ed-runbar");

  // ================================================================ validación
  function computeProblems(): Problem[] {
    const out: Problem[] = [];
    const viewsProblem = validateViews(doc.views, doc.flows);
    if (viewsProblem) out.push({ sev: "grave", head: true, msg: viewsProblem });
    if (!doc.name.trim()) out.push({ sev: "grave", head: true, msg: "La plantilla no tiene nombre" });
    const varNames = new Set<string>(), seen = new Set<string>();
    for (const v of doc.vars) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(v.name)) out.push({ sev: "grave", varUid: v.uid, msg: v.name ? `La entrada «${v.name}» debe ir en MAYÚSCULAS, con letras, números o _ y empezar con letra` : "Hay una entrada sin nombre" });
      else if (seen.has(v.name)) out.push({ sev: "grave", varUid: v.uid, msg: `La entrada ${v.name} está repetida` });
      seen.add(v.name); varNames.add(v.name);
    }
    const missingVars = new Set<string>();
    doc.flows.forEach((f, fIdx) => {
      if (doc.flows.length > 1 && !f.name.trim()) out.push({ sev: "aviso", flow: fIdx, msg: "Un flujo no tiene nombre" });
      if (f.steps.length < 2) out.push({ sev: "aviso", flow: fIdx, msg: `El flujo «${f.name || "sin nombre"}» solo tiene el disparador: agrégale tarjetas` });
      const ids = new Set(f.steps.map(s => s.id));
      const pp = LZ.posProblem(f.steps); if (pp) out.push({ sev: "aviso", flow: fIdx, msg: `Flujo «${f.name || "sin nombre"}»: ${pp}. Se ignora al guardar (solo era la posición en el lienzo)` });
      const saveAt = new Map<string, number>();     // {{steps.X}}: X = «guardar como» o el id de la tarjeta
      f.steps.forEach((s, i) => { const sa = R(s).saveAs; if (typeof sa === "string" && sa && !saveAt.has(sa)) saveAt.set(sa, i); });
      f.steps.forEach((s, i) => { if (!saveAt.has(s.id)) saveAt.set(s.id, i); });
      const usedSave = new Map<string, string>();
      const li = loopInfo(f.steps);
      for (const k of li.openStarts) out.push({ sev: "grave", flow: fIdx, step: f.steps[k].id, msg: `«${f.steps[k].title}» no tiene su «Fin del ciclo»: sin él no se sabe qué tarjetas repetir`, fix: { label: "Agregar «Fin del ciclo» al final", run: () => addEndFor(fIdx, f.steps[k].id) } });
      for (const k of li.orphanEnds) out.push({ sev: "grave", flow: fIdx, step: f.steps[k].id, msg: `«${f.steps[k].title}» cierra un ciclo que no empezó: falta un «Por cada fila» antes`, fix: { label: "Quitar esta tarjeta", run: () => removeIds(fIdx, [f.steps[k].id], "Fin del ciclo suelto quitado") } });
      for (const p of li.pairs) { const rn = rowName(f.steps[p.s]); if (!saveAt.has(rn)) saveAt.set(rn, p.s); }
      const before = out.length;
      f.steps.forEach((s, i) => {
        const r = R(s), card = cardOf(s), where = { flow: fIdx, step: s.id };
        const name = `«${s.title || card?.label || s.id}»`;
        if (!s.title?.trim()) out.push({ sev: "grave", ...where, key: "title", msg: `La tarjeta ${i + 1} no tiene título` });
        for (const fd of card?.fields ?? []) {
          if (!visible(fd, r)) continue;
          const v = getK(r, fd.key), d = drafts.get(`${f.id}|${s.id}|${fd.key}`);
          if (fd.type === "json" && d !== undefined) {
            let pos = ""; try { JSON.parse(d); } catch (e) { const m = /position (\d+)/.exec((e as Error).message); if (m) { const k = +m[1], line = d.slice(0, k).split("\n").length; pos = ` cerca de la línea ${line}: «${oneLine(d.slice(Math.max(0, k - 12), k + 8), 24)}»`; } }
            out.push({ sev: "grave", ...where, key: fd.key, msg: `${name}: «${fd.label}» no es JSON válido${pos}. Revisa comillas dobles, comas sobrantes y llaves` });
          } else if (fd.required && isEmpty(v)) out.push({ sev: "grave", ...where, key: fd.key, msg: `${name}: falta «${fd.label}»` });
          if (fd.type === "cron" && typeof v === "string" && v.trim() && !cronOk(v)) out.push({ sev: "grave", ...where, key: fd.key, msg: `${name}: el horario debe tener 5 partes (minuto hora día mes día-semana)` });
          if (fd.type === "saveAs" && typeof v === "string" && v) {
            if (!/^\w+$/.test(v)) out.push({ sev: "grave", ...where, key: fd.key, msg: `${name}: «${v}» no sirve como nombre de resultado (solo letras, números y _, sin espacios)` });
            // repetido: válido si van en caminos distintos de un «Si…» (p. ej. dos formas de conseguir «productos»); si no, la segunda pisa a la primera
            else if (usedSave.has(v)) out.push({ sev: "aviso", ...where, key: fd.key, msg: `${name}: «${v}» también lo guarda «${usedSave.get(v)}». Está bien si van en caminos distintos de un «Si…»; si no, esta tarjeta reemplaza ese resultado` });
            else usedSave.set(v, s.title || s.id);
          }
          if (fd.type === "account" && fd.service && host.accounts) {
            const mine = host.accounts.filter(a => a.service === fd.service), ref = typeof v === "string" ? v.trim() : "";
            if (ref && !ref.includes("{{") && !mine.some(a => a.id === ref || a.name.toLowerCase() === ref.toLowerCase())) out.push({ sev: "aviso", ...where, key: fd.key, msg: `${name}: la cuenta «${ref}» no existe en Tools y MCP → Cuentas` });
            else if (!ref && mine.length === 0) out.push({ sev: "aviso", ...where, key: fd.key, msg: `${name}: aún no tienes una cuenta de ${SERVICES[fd.service].label}; créala en Tools y MCP → Cuentas` });
            else if (!ref && mine.length > 1) out.push({ sev: "aviso", ...where, key: fd.key, msg: `${name}: tienes varias cuentas de ${SERVICES[fd.service].label}; elige cuál usa esta tarjeta` });
          }
          if (fd.type === "mcpServer" && typeof v === "string" && v && !host.mcp.some(m => m.name === v)) out.push({ sev: "aviso", ...where, key: fd.key, msg: `${name}: el servidor MCP «${v}» no está conectado en Tools y MCP` });
          if (fd.key === "pass" && typeof v === "string" && v && !/\{\{\s*vars\./.test(v)) out.push({ sev: "aviso", ...where, key: fd.key, msg: `${name}: la contraseña está escrita en la tarjeta; usa una entrada secreta` });
        }
        if (isCodeStep(s) && approvedSet && !approvedSet.has(codeHash(s))) out.push({ sev: "aviso", ...where, key: "approval", msg: `${name}: su código está pendiente de aprobación. Por horario, carpeta, webhook o Telegram no corre hasta que lo apruebes (a mano te lo pregunta antes de ejecutar)` });
        // referencias {{steps.x}} y {{vars.X}}
        const ss = strings(r);
        const keyWith = (needle: RegExp) => card?.fields.find(fd => strings(getK(r, fd.key)).some(x => needle.test(x)))?.key ?? "title";
        const around = loopsAround(li.pairs, i);
        for (const p of li.pairs) {                    // la fila actual solo existe dentro de su ciclo
          if (around.includes(p) || i === p.s) continue;
          const rn = rowName(f.steps[p.s]);
          if (matchAll(STEP_RE, ss).includes(rn) && saveAt.get(rn) === p.s) out.push({ sev: "aviso", ...where, key: keyWith(new RegExp(`\\{\\{\\s*steps\\.${rn}\\b`)), msg: `${name} usa {{steps.${rn}}} fuera del ciclo «${f.steps[p.s].title}»: ahí solo queda la última fila. Para todo lo juntado usa {{steps.${refOf(f.steps[p.e])}}}` });
        }
        for (const ref of matchAll(STEP_RE, ss)) {
          if (ref === "error") continue;                 // {{steps.error.mensaje}}: lo deja una tarjeta con «Si falla: seguir»
          if (ref === "ciclo") { if (!around.length) out.push({ sev: "aviso", ...where, key: keyWith(/\{\{\s*steps\.ciclo\b/), msg: `${name} usa {{steps.ciclo…}} fuera de un ciclo: ahí no tiene valor` }); continue; }
          const at = saveAt.get(ref), key = keyWith(new RegExp(`\\{\\{\\s*steps\\.${ref}\\b`));
          if (at === undefined) out.push({ sev: "grave", ...where, key, msg: `${name} usa {{steps.${ref}}}, pero ninguna tarjeta de este flujo se llama así (ni por «Guardar resultado como» ni por su id)` });
          else if (at >= i) out.push({ sev: "grave", ...where, key, msg: `${name} usa {{steps.${ref}}}, que se calcula después (tarjeta ${at + 1}); muévela antes o cambia el dato` });
        }
        for (const vn of matchAll(VAR_RE, ss)) if (!varNames.has(vn) && !missingVars.has(vn + "|" + fIdx + "|" + s.id)) {
          missingVars.add(vn + "|" + fIdx + "|" + s.id);
          out.push({ sev: "grave", ...where, key: keyWith(new RegExp(`\\{\\{\\s*vars\\.${vn}\\b`)), msg: `${name} usa la entrada ${vn}, que no existe`, fix: { label: `Crear entrada ${vn}`, run: () => createVar(vn) } });
        }
        // saltos
        if (s.kind === "logic" && r.op === "if") {
          if (typeof r.then === "string" && r.then && !ids.has(r.then)) out.push({ sev: "grave", ...where, key: "then", msg: `${name}: el camino «Sí» va a una tarjeta que ya no existe` });
          if (typeof r.else === "string" && r.else && !ids.has(r.else)) out.push({ sev: "grave", ...where, key: "else", msg: `${name}: el camino «No» va a una tarjeta que ya no existe` });
          if (!r.then) out.push({ sev: "aviso", ...where, key: "then", msg: `${name}: si la respuesta es Sí el flujo termina; elige a qué tarjeta ir` });
        }
        if (typeof s.next === "string" && !ids.has(s.next)) out.push({ sev: "grave", ...where, key: "__next", msg: `${name}: «Después de esta tarjeta» apunta a una tarjeta que ya no existe` });
        if (s.kind === "logic" && r.op === "switch") {
          (Array.isArray(r.cases) ? r.cases as Rec[] : []).forEach((c, k) => {
            if (!caseVal(c).trim()) out.push({ sev: "grave", ...where, key: "cases", msg: `${name}: al caso ${k + 1} le falta con qué se compara` });
            if (typeof c.to === "string" && c.to && !ids.has(c.to)) out.push({ sev: "grave", ...where, key: "cases", msg: `${name}: el caso ${k + 1} va a una tarjeta que ya no existe` });
          });
          if (typeof r.default === "string" && r.default && !ids.has(r.default)) out.push({ sev: "grave", ...where, key: "default", msg: `${name}: «Si ninguno calza» va a una tarjeta que ya no existe` });
        }
        if (s.kind === "logic" && r.op === "approve") for (const k of ["then", "else"]) { const to = r[k]; if (typeof to === "string" && to && !ids.has(to)) out.push({ sev: "grave", ...where, key: k, msg: `${name}: un camino va a una tarjeta que ya no existe` }); }
        if (s.kind === "logic" && r.op === "call") {
          if (typeof r.flow === "string" && r.flow && !doc.flows.some(x => x.id === r.flow)) out.push({ sev: "grave", ...where, key: "flow", msg: `${name}: el flujo elegido ya no existe` });
          if (r.flow === f.id) out.push({ sev: "grave", ...where, key: "flow", msg: `${name}: un flujo no puede ejecutarse a sí mismo (daría vueltas sin fin)` });
        }
        if (r.onError === "goto" && (typeof r.onErrorTo !== "string" || !ids.has(r.onErrorTo))) out.push({ sev: "grave", ...where, key: "onErrorTo", msg: `${name}: elige a qué tarjeta ir si falla` });
      });
      // tarjetas a las que ningún camino llega
      const at = new Map(f.steps.map((s, i) => [s.id, i] as const)), reach = new Set<number>(), stack = [0];
      while (stack.length) {
        const i = stack.pop()!; if (i < 0 || i >= f.steps.length || reach.has(i)) continue; reach.add(i);
        const s = f.steps[i], r = R(s);
        if (r.onError === "goto" && typeof r.onErrorTo === "string") stack.push(at.get(r.onErrorTo) ?? -1);
        if (s.kind === "logic" && r.op === "paralelo") { for (const rm of ramasDe(s)) stack.push(at.get(rm.desde) ?? -1); stack.push(at.get(luegoDe(s)) ?? -1); continue; }   // sus ramas y donde se juntan
        const outs = outsOf(s);
        if (s.kind === "logic" && r.op === "if") { for (const t of [r.then, r.else]) if (typeof t === "string") stack.push(at.get(t) ?? -1); }
        else if (outs) { for (const o of outs) if (typeof o.to === "string") stack.push(at.get(o.to) ?? -1); else if (o.to === undefined) stack.push(i + 1); }
        else if (s.kind === "logic" && r.op === "return") { /* termina el flujo */ }
        else if (typeof s.next === "string") stack.push(at.get(s.next) ?? -1);
        else if (s.next !== null) stack.push(i + 1);
      }
      f.steps.forEach((s, i) => { if (!reach.has(i)) out.push({ sev: "aviso", flow: fIdx, step: s.id, msg: `«${s.title || s.id}» nunca se ejecuta: ningún camino llega a ella (revisa los «Sí/No» y «Después de esta tarjeta»)` }); });
      if (!out.slice(before).some(p => p.sev === "grave")) {
        const err = validateSteps(f.steps.map(cleanStep), { flows: doc.flows.map(x => x.id), self: f.id });
        if (err) out.push({ sev: "grave", flow: fIdx, msg: `El guardado lo rechazaría: ${err}` });
      }
    });
    if (doc.flows.length > 1) { const cyc = callCycle(doc.flows); if (cyc) out.push({ sev: "grave", head: true, msg: `Hay ${cyc}. Quita una de esas tarjetas «Ejecutar otro flujo»` }); }
    doc.flows.forEach((f, fIdx) => { if (f.onError && !doc.flows.some(x => x.id === f.onError!.flow && x.id !== f.id)) out.push({ sev: "aviso", flow: fIdx, msg: "El flujo de error elegido para este flujo ya no existe: elige otro arriba" }); });
    if (doc.onError && !doc.flows.some(x => x.id === doc.onError)) out.push({ sev: "aviso", head: true, msg: "El flujo de error elegido ya no existe: elige otro en Entradas" });
    return out;
  }
  // ---- aprobación de código: el host guarda las huellas aprobadas y el editor solo compara (la huella se calcula igual aquí que en el host)
  let approvedSet: Set<string> | null = host.codeApproved ? new Set(host.codeApproved) : null;
  const approvedOf = (s: Step): boolean | undefined => (approvedSet && isCodeStep(s) ? approvedSet.has(codeHash(s)) : undefined);
  const stateText = (ok: boolean | undefined) => (ok === undefined ? "Sin comprobar" : ok ? "Aprobado" : "Pendiente de aprobación");
  function refreshCodeState() {
    const i = stepIdx(sel); if (i < 0 || formEl.hidden) return;
    const ok = approvedOf(flow().steps[i]);
    formEl.querySelectorAll<HTMLElement>("[data-cd=state]").forEach(el => { el.textContent = stateText(ok); el.className = `cd-state ${ok ? "ok" : "pend"}`; });
    formEl.querySelectorAll<HTMLElement>("[data-act=code-approve]").forEach(el => { el.textContent = ok ? "Revisar de nuevo" : "Revisar y aprobar…"; el.classList.toggle("pri", !ok); });
  }
  const visible = (fd: Field, r: Rec) => !fd.when || fd.when[1].includes(String(getK(r, fd.when[0]) ?? ""));
  const graves = () => problems.filter(p => p.sev === "grave");
  const stepProblems = (stepId: string) => problems.filter(p => p.flow === fi && p.step === stepId);

  // ================================================================ mutaciones
  function mutate(fn: () => void, key = "", level: "full" | "light" = "full") { snap(key); fn(); level === "full" ? render() : light(); }
  function nextStepId(f: Flow) { let n = 0; for (const s of f.steps) { const m = /^s(\d+)$/.exec(s.id); if (m) n = Math.max(n, +m[1]); } return "s" + (n + 1); }
  function dedupeSave(f: Flow, s: Step) {
    const r = R(s); const b = r.saveAs; if (typeof b !== "string" || !b) return;
    const used = new Set(f.steps.filter(x => x !== s).map(x => R(x).saveAs));
    let name = b, n = 2; while (used.has(name)) name = b + n++;
    r.saveAs = name;
  }
  function newIds(f: Flow, n: number) { const ids: string[] = []; const tmp: Flow = { ...f, steps: [...f.steps] }; for (let k = 0; k < n; k++) { const id = nextStepId(tmp); ids.push(id); tmp.steps.push({ id } as Step); } return ids; }
  const LOOP_START = CARDS.find(c => c.kind === "logic" && c.op === "each"), LOOP_END = CARDS.find(c => c.kind === "logic" && c.op === "endEach");
  function addEndFor(fIdx: number, eachId: string) {
    const f = doc.flows[fIdx]; if (!LOOP_END) return;
    mutate(() => { const e = newStep(LOOP_END, newIds(f, 1)[0]); dedupeSave(f, e); f.steps.push(e); });
    status("«Fin del ciclo» agregado al final: muévelo para dejar dentro solo las tarjetas que se repiten", true);
  }
  function removeIds(fIdx: number, ids: string[], msg: string) {
    const f = doc.flows[fIdx];
    mutate(() => { f.steps = f.steps.filter(x => !ids.includes(x.id)); if (ids.includes(sel ?? "")) { sel = null; formOpen = false; } });
    status(msg, true);
  }
  /** Pareja del ciclo de una tarjeta «Por cada fila» o «Fin del ciclo». */
  function pairOf(f: Flow, id: string) { const i = f.steps.findIndex(x => x.id === id); return loopInfo(f.steps).pairs.find(p => p.s === i || p.e === i); }
  const pairKey = (f: Flow, steps: Step[]) => loopInfo(steps).pairs.map(p => steps[p.s].id + ">" + steps[p.e].id).sort().join(",");
  function insertCard(card: CardDef, at: number, where?: LZ.Pos) {
    const f = flow();
    if (card.kind === "logic" && card.op === "endEach") {
      const li = loopInfo(f.steps);
      if (!li.openStarts.some(k => k < at)) { status("«Fin del ciclo» va siempre junto a su «Por cada fila»: arrastra «Por cada fila» y llegan los dos"); return; }
    }
    if (card.kind === "logic" && card.op === "each" && LOOP_END) {
      at = Math.max(1, Math.min(at, f.steps.length));
      mutate(() => {
        const [a, b] = newIds(f, 2), s1 = newStep(card, a), s2 = newStep(LOOP_END, b);
        f.steps.splice(at, 0, s1, s2); dedupeSave(f, s1); dedupeSave(f, s2); sel = a; formOpen = true; formTab = "cfg"; placeNew(f, [s1, s2], at, where);
      });
      status("Ciclo agregado: «Por cada fila» y su «Fin del ciclo». Pon adentro (con el + del medio o arrastrando) las tarjetas que se repiten", true);
      scrollToSel(); return;
    }
    if (card.kind === "trigger") {
      mutate(() => { const id = f.steps[0]?.id ?? "t"; f.steps[0] = newStep(card, id); sel = id; formOpen = true; });
      status(`Disparador cambiado a «${card.label}»`, true); return;
    }
    at = Math.max(1, Math.min(at, f.steps.length));
    let note = "";
    mutate(() => {
      const s = newStep(card, nextStepId(f)); dedupeSave(f, s);
      const prev = f.steps[at - 1], after = f.steps[at];
      if (prev && after && prev.kind === "logic") {   // insertar tras un "si": la tarjeta nueva queda en ese camino
        const pr = R(prev);
        if (pr.op === "if" && pr.then === after.id) { pr.then = s.id; note = ` · el camino «Sí» de «${prev.title}» ahora pasa por ella`; }
        else if (pr.op === "if" && pr.else === after.id) { pr.else = s.id; note = ` · el camino «No» de «${prev.title}» ahora pasa por ella`; }
      }
      f.steps.splice(at, 0, s); sel = s.id; formOpen = true; placeNew(f, [s], at, where);
    });
    status(`«${card.label}» agregada en la posición ${at + 1}${note}`, true);
    scrollToSel();
  }
  const paraleloQueContieneId = (id: string) => !!LO.paraleloDe(flow().steps, id);
  /** Aplica el resultado de una operación de LO sobre las tarjetas; si no se puede, lo dice (en español) y no toca nada. Las tarjetas nuevas que no tengan sitio lo reciben junto a la tarjeta de referencia. */
  function aplicarOps(res: LO.Res, ref?: string, dir?: LO.Dir, seleccion?: string): boolean {
    if (!res.ok) { status(res.error); return false; }
    const f = flow(), before = new Set(f.steps.map(x => x.id));
    mutate(() => {
      f.steps = res.steps; sel = seleccion ?? res.nuevo; formOpen = true; formTab = "cfg";
      if (LZ.hasFree(f.steps.filter(x => before.has(x.id)))) {            // el flujo ya tiene posiciones propias: las tarjetas nuevas se acomodan junto a la de referencia
        const news = f.steps.filter(x => !before.has(x.id)), rest = f.steps.filter(x => before.has(x.id)), ps = LZ.posicionesLibres(rest, lzDir), taken = [...ps];
        const at = Math.max(0, rest.findIndex(x => x.id === ref)), base0 = ps[at] ?? { x: LZ.MARGIN_X, y: LZ.MARGIN_Y };
        const main = lzDir === "v" ? LZ.LAYOUT_H + 70 : W + 80, cross = lzDir === "v" ? W + 60 : LZ.LAYOUT_H + 40;
        const off = (m: number, c: number): LZ.Pos => (lzDir === "v" ? { x: base0.x + c, y: base0.y + m } : { x: base0.x + m, y: base0.y + c });
        news.forEach(x => {
          const par = esParaleloStep(x), want = dir === "fwd" ? off(main, 0) : dir === "back" ? off(-main, 0) : par ? off(-main, 0) : off(0, dir === "up" ? -cross : cross);
          const q = LZ.freeSpot(taken, want, lzDir); x.pos = q; taken.push(q);
        });
      }
    });
    status(res.nota, true);
    scrollToSel();
    return true;
  }
  const esParaleloStep = (x: Step) => x.kind === "logic" && R(x).op === "paralelo";
  /** Una manija «+» (delante, detrás, arriba, abajo) o «Agregar rama»: con la tarjeta que se eligió en la lista. */
  function agregarConManija(a: LO.Accion | Division | { rama: string }, card: CardDef, anchor: HTMLElement) {
    const f = flow();
    if (card.kind === "trigger") { status("El disparador no se agrega: es donde empieza el flujo. Cámbialo desde la lista de tarjetas."); return; }
    if (card.kind === "logic" && (card.op === "each" || card.op === "endEach")) { status("Un ciclo va con su «Fin del ciclo»: agrégalo con el «+» de entre dos tarjetas, y luego ponle adentro lo que se repite."); return; }
    const nuevo = newStep(card, nextStepId(f)); dedupeSave(f, nuevo);
    if ("dividir" in a) {
      if (card.kind === "logic" && ["if","switch","approve","return","loop","paralelo"].includes(card.op ?? "")) { status("Empieza la rama con una acción. Después puedes agregarle controles desde el lienzo."); return; }
      if (!a.primera) { openPop({ type: "pick", at: stepIdx(a.dividir) + 1, anchor, accion: { ...a, primera: nuevo } }); return; }
      nuevo.id = LO.idLibre(f.steps, [a.primera.id]);
      dedupeSave({ ...f, steps: [...f.steps, a.primera] }, nuevo);
      aplicarOps(LO.dividirSalida(f.steps, a.dividir, a.salida, a.primera, nuevo), a.dividir, "fwd"); return;
    }
    if ("rama" in a) { aplicarOps(LO.agregarRamaAlFinal(f.steps, a.rama, nuevo), a.rama, "down", a.rama); return; }   // sigue abierto el formulario del paralelo
    aplicarOps(LO.aplicar(f.steps, a, nuevo), a.id, a.dir);
  }
  /** Cambios sobre las ramas de un «En paralelo» desde su formulario o su carril. */
  function cambiarRamas(pid: string, res: LO.Res, key: string) {
    if (!res.ok) { status(res.error); render(); return; }
    mutate(() => { flow().steps = res.steps; if (!flow().steps.some(x => x.id === sel)) sel = pid; }, key, "full");
    status(res.nota, true);
  }
  function moveStep(from: number, to: number) {
    const f = flow(); if (from < 1 || from >= f.steps.length) return;
    const at = Math.max(1, Math.min(to > from ? to - 1 : to, f.steps.length - 1));
    if (at === from) return;
    const trial = [...f.steps]; const [mv] = trial.splice(from, 1); trial.splice(at, 0, mv);
    const li = loopInfo(trial);
    if (pairKey(f, f.steps) !== pairKey(f, trial) || li.openStarts.length > loopInfo(f.steps).openStarts.length || li.orphanEnds.length > loopInfo(f.steps).orphanEnds.length) {
      const op = opOf(mv);
      status(op === "each" ? "No se puede: «Por cada fila» debe quedar antes de su «Fin del ciclo» y sin cruzarse con otro ciclo"
        : op === "endEach" ? "No se puede: «Fin del ciclo» debe quedar después de su «Por cada fila» y sin cruzarse con otro ciclo"
        : "No se puede mover ahí: rompería el orden de un ciclo");
      focusNode(mv.id); return;
    }
    mutate(() => { f.steps = trial; sel = mv.id; });
    const inside = loopsAround(loopInfo(f.steps).pairs, at).pop();
    status(`Tarjeta movida a la posición ${at + 1}${isLoopOp(mv) ? "" : inside ? ` · quedó DENTRO del ciclo «${f.steps[inside.s].title}»` : loopsAround(loopInfo(f.steps).pairs, at).length === 0 && loopInfo(f.steps).pairs.length ? " · quedó fuera de los ciclos" : ""}`, true);
    focusNode(sel);
  }
  function deleteStep(id: string) {
    const f = flow(), i = f.steps.findIndex(s => s.id === id); if (i < 1) return;
    const pr = isLoopOp(f.steps[i]) ? pairOf(f, id) : undefined;
    if (pr) { loopAsk = { eachId: f.steps[pr.s].id, endId: f.steps[pr.e].id, from: id }; renderBanner(); (bannerEl.querySelector("button") as HTMLElement | null)?.focus(); return; }
    const t = f.steps[i].title;
    mutate(() => { f.steps.splice(i, 1); sel = f.steps[Math.min(i, f.steps.length - 1)]?.id ?? null; if (i >= f.steps.length) sel = f.steps[f.steps.length - 1]?.id ?? null; formOpen = false; });
    status(`Tarjeta «${t}» eliminada`, true);
    focusNode(sel);
  }
  function duplicateStep(id: string) {
    const f = flow(), i = f.steps.findIndex(s => s.id === id); if (i < 1) return;
    const pr = isLoopOp(f.steps[i]) ? pairOf(f, id) : undefined;
    if (pr) {                                      // un ciclo se duplica entero, con su contenido
      mutate(() => {
        const block = f.steps.slice(pr.s, pr.e + 1).map(x => structuredClone(x)), ids = newIds(f, block.length), map = new Map(block.map((x, k) => [x.id, ids[k]]));
        for (const x of block) { const r = R(x); x.id = map.get(x.id)!; for (const k of ["next", "then", "else"]) if (typeof r[k] === "string" && map.has(r[k] as string)) r[k] = map.get(r[k] as string); }
        block[0].title += " (copia)";
        for (const x of block) if (LZ.validPos(x.pos)) x.pos = LZ.clampPos({ x: x.pos.x + 60, y: x.pos.y + 60 });
        f.steps.splice(pr.e + 1, 0, ...block); for (const x of block) dedupeSave(f, x); sel = block[0].id;
      });
      status("Ciclo duplicado con su contenido", true); focusNode(sel); return;
    }
    mutate(() => { const c = structuredClone(f.steps[i]); c.id = nextStepId(f); c.title = `${c.title} (copia)`; delete c.next; f.steps.splice(i + 1, 0, c); dedupeSave(f, c); sel = c.id; if (LZ.validPos(c.pos)) { const rest = f.steps.filter(x => x !== c); c.pos = LZ.freeSpot(LZ.posicionesLibres(rest, lzDir), { x: c.pos.x + 40, y: c.pos.y + 40 }, lzDir); } });
    status("Tarjeta duplicada", true); focusNode(sel);
  }
  function createVar(name: string) {
    if (doc.vars.some(v => v.name === name)) return;
    mutate(() => { doc.vars.push({ uid: uid(), name, description: "", def: "", secret: /PASS|CLAVE|TOKEN|SECRET|KEY/.test(name) }); });
    status(`Entrada ${name} creada · complétala en la pestaña Entradas`, true);
  }
  function changeVariant(s: Step, card: CardDef) {
    const old = cardOf(s); if (old === card) return;
    mutate(() => {
      const r = R(s);
      const keep = new Set(["id", "kind", "title", "anim", "retries", "next", "saveAs"]);
      const newTop = new Set(card.fields.map(f => f.key.split(".")[0]));
      for (const f of old?.fields ?? []) { const top = f.key.split(".")[0]; if (!newTop.has(top) && !keep.has(top)) delete r[top]; }
      for (const [k, v] of Object.entries(card.defaults)) if (k !== "title" && r[k] === undefined) r[k] = structuredClone(v);
      if (old && s.title === old.defaults.title) s.title = String(card.defaults.title ?? s.title);
      if (card.opKey) { if (card.opKey === "channel" && card.op === "ide") delete r.channel; else r[card.opKey] = card.op; }
      if (card.writes) r.writes = true; else delete r.writes;
      if (!card.fields.some(f => f.type === "saveAs")) delete r.saveAs; else if (r.saveAs === undefined && card.defaults.saveAs) { r.saveAs = card.defaults.saveAs; dedupeSave(flow(), s); }
    });
    status(`Ahora es «${card.label}»`, true);
  }
  /** Renombrar un resultado o una entrada actualiza sus usos en las tarjetas. */
  function renameRefs(kind: "steps" | "vars", oldN: string, newN: string, flows: Flow[]) {
    const re = new RegExp(`(\\{\\{\\s*${kind}\\.)${oldN}\\b`, "g"); let n = 0;
    for (const f of flows) f.steps = f.steps.map(s => {
      const out = mapStrings(s, x => x.replace(re, (_m, p: string) => { n++; return p + newN; })) as Step;
      return out;
    });
    return n;
  }

  // ================================================================ probar
  const refOf = (x: Step) => { const sa = R(x).saveAs; return typeof sa === "string" && /^\w+$/.test(sa) ? sa : x.id; };
  /** Firma acumulada: cambia si cambia la tarjeta o alguna anterior (o las entradas). */
  function sigsOf(f: Flow) {
    const m = new Map<string, string>(); let acc = JSON.stringify(doc.vars.map(v => [v.name, v.def]));
    for (const x of f.steps) { acc += "|" + JSON.stringify(LZ.sinPos(x)); m.set(x.id, acc); }     // moverla no cambia lo que se ejecuta: la prueba sigue vigente
    return m;
  }
  type Res = { rec?: RunStepRecord; stale: boolean; outside: boolean; turns: number; turn: number };
  /** Resultado de una tarjeta: la última vuelta (o la elegida en «Datos» si `pick`). */
  function resOf(f: Flow, id: string, sg = sigsOf(f), pick = false): Res | null {
    const t = tests.get(f.id); if (!t) return null;
    const all = t.recs.get(id) ?? [], turns = all.length;
    const turn = pick && turnSel.has(id) ? Math.min(turnSel.get(id)!, turns - 1) : turns - 1;
    const rec = all[turn];
    const ui = t.upTo ? f.steps.findIndex(x => x.id === t.upTo) : -1;
    return { rec, stale: !!rec && sg.get(id) !== t.sigs.get(id), outside: !rec && ui >= 0 && f.steps.findIndex(x => x.id === id) > ui, turns, turn: Math.max(0, turn) };
  }
  const botsUsing = () => (base ? host.bots.filter(b => b.template?.id === base!.id) : []);
  function runTest(upTo?: string) {
    if (!on.test || testing) return;
    closePop(false);
    problems = computeProblems();
    const block = problems.filter(p => p.sev === "grave" && (p.head || p.varUid || p.flow === fi));
    if (block.length) {
      probsOpen = true; render();
      status(`No se puede probar todavía: ${block[0].msg}${block.length > 1 ? ` (y ${block.length - 1} más, lista abajo)` : ""}`);
      return;
    }
    const t = build(); t.version = base?.version ?? 1;              // se prueba lo que ves, sin guardar ni subir versión
    const f = flow(), u = upTo ? f.steps.find(x => x.id === upTo) : undefined;
    testing = { flowId: f.id, sigs: sigsOf(f), upTo: u?.id };
    status(`Probando «${f.name}»${u ? ` hasta «${u.title}»` : ""}… Lee de verdad; lo que escribe o envía no se ejecuta en la prueba.`);
    renderHead(); if (view === "flow") renderCanvas(); renderForm();
    on.test(structuredClone(t), f.id, u?.id, testBot || undefined);
  }
  function renderTestBox() {
    const box = $(".ed-testbox");
    if (!on.test) { box.hidden = true; return; }
    const bots = botsUsing();
    if (testBot && !bots.some(b => b.id === testBot)) testBot = "";
    const html = `${bots.length ? `<select data-ft="testbot" aria-label="Probar con las entradas de" title="Con qué entradas se prueba">${[["", "Con valores por defecto"], ...bots.map(b => [b.id, `Con las entradas de ${b.name}`])].map(([v, l]) => `<option value="${esc(v)}" ${v === testBot ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>` : ""}<button class="btn ed-test" data-act="test" ${testing || view !== "flow" ? "disabled" : ""} title="Corre el flujo «${esc(flow().name)}» con datos reales. Lee de verdad; lo que escribe o envía no se ejecuta en la prueba.">${testing ? `<span class="spin" aria-hidden="true"></span>Probando…` : `${IC.play}Probar`}</button>`;
    if (html === testBoxHtml) return;
    const a = document.activeElement as HTMLElement | null;
    if (a && box.contains(a) && a.tagName === "SELECT") return;     // no pisar el selector abierto
    const wasBtn = !!a && box.contains(a);
    testBoxHtml = html; box.innerHTML = html;
    if (wasBtn) box.querySelector<HTMLElement>("[data-act=test]")?.focus();
  }
  /** Destino para insertar un {{…}} desde «Datos»: el último campo de texto con cursor, si es de una tarjeta posterior. */
  function insertTarget(fromIdx: number) {
    const lc = lastCaret; if (!lc || lc.flowId !== flow().id) return null;
    const j = stepIdx(lc.stepId); if (j <= fromIdx) return null;
    const st = flow().steps[j], fd = cardOf(st)?.fields.find(x => x.key === lc.key);
    return { lc, st, label: lc.key === "title" ? "Título" : fd?.label ?? lc.key };
  }
  function useToken(tok: string, fromIdx: number) {
    const tg = insertTarget(fromIdx);
    if (tg) {
      const r = R(tg.st), cur = String(getK(r, tg.lc.key) ?? ""), a = Math.min(tg.lc.a, cur.length), b = Math.min(tg.lc.b, cur.length);
      mutate(() => { if (tg.lc.key === "title") tg.st.title = cur.slice(0, a) + tok + cur.slice(b); else setK(r, tg.lc.key, cur.slice(0, a) + tok + cur.slice(b)); }, "", "light");
      lastCaret = { ...tg.lc, a: a + tok.length, b: a + tok.length };
      status(`Insertado ${tok} en «${tg.label}» de «${tg.st.title}»`, true);
    } else copyText(tok, `Copiado ${tok}: pégalo en el campo que quieras`);
  }
  function copyText(txt: string, ok: string) {
    const fail = () => status(`No pude copiar automáticamente. Selecciónalo y copia: ${oneLine(txt, 80)}`);
    try { navigator.clipboard.writeText(txt).then(() => status(ok), fail); } catch { fail(); }
  }
  function dataHtml(s: Step, i: number): string {
    const f = flow(), rs = resOf(f, s.id, undefined, true), ref = refOf(s);
    const turnPick = rs && rs.turns > 1 ? `<label class="dt-turn"><span>Vuelta</span><select data-ft="turn" data-id="${esc(s.id)}" aria-label="Ver la vuelta">${Array.from({ length: rs.turns }, (_, k) => `<option value="${k}" ${k === rs.turn ? "selected" : ""}>${k + 1} de ${rs.turns}</option>`).join("")}</select></label>` : "";
    const retry = (txt: string) => `<button class="btn sm pri" data-act="test-upto" data-id="${esc(s.id)}" ${testing ? "disabled" : ""}>${IC.play}${txt}</button>`;
    if (!on.test) return `<p class="empty sm">La prueba no está disponible aquí.</p>`;
    if (testing?.flowId === f.id) return `<div class="dt-empty"><span class="spin" aria-hidden="true"></span><p>Probando… en unos segundos verás aquí lo que devuelve esta tarjeta.</p></div>`;
    if (!rs) return `<div class="dt-empty"><p><b>Aún no hay datos de esta tarjeta.</b></p><p class="help">Prueba el flujo para ver lo que devuelve cada tarjeta y reutilizar sus campos (nombre, precio, cantidad…) en las siguientes con el botón { }. Lee de verdad; lo que escribe o envía no se ejecuta en la prueba.</p>${i > 0 ? retry("Probar hasta aquí") : ""}</div>`;
    const stale = rs.stale ? `<p class="dt-stale">${IC.warn}<span>Desactualizado: cambiaste esta tarjeta o una anterior después de probar.</span> ${retry("Probar de nuevo")}</p>` : "";
    const rec = rs.rec;
    if (!rec) return `${stale}<div class="dt-empty"><p><b>${rs.outside ? "La prueba se detuvo antes de esta tarjeta." : "La prueba no llegó a esta tarjeta."}</b></p><p class="help">${rs.outside ? "Probaste solo hasta una tarjeta anterior." : "El flujo tomó otro camino (por ejemplo, un «Si…» que fue por el otro lado) o terminó antes."}</p>${i > 0 ? retry("Probar hasta aquí") : ""}</div>`;
    const headline = turnPick + `<p class="dt-head r-${rec.skipped ? "skip" : rec.status === "error" ? "err" : "ok"}">${rec.skipped ? IC.skip : rec.status === "error" ? IC.warn : IC.ok}<b>${esc(dataSummary(rec))}</b>${rec.skipped ? "" : `<small>${fmtN(rec.ms)} ms</small>`}</p>`;
    if (rec.skipped) return `${stale}${headline}<p class="help">En la prueba no se ejecutan las tarjetas que escriben o envían (archivos, correos, WhatsApp…). En una ejecución real sí lo hace.</p>`;
    if (rec.status === "error") return `${stale}${headline}<div class="errbox">${esc(rec.error ?? "Sin detalle")}</div>`;
    const d = dataOf(rec);
    if (d === undefined) return `${stale}${headline}<p class="help">Esta tarjeta no devuelve datos.</p>`;
    const tg = insertTarget(i);
    const how = tg ? `Click en un valor para insertarlo en <b>«${esc(tg.label)}»</b> de <b>«${esc(tg.st.title)}»</b>, donde dejaste el cursor.`
      : `Click en un valor para copiar su <code>{{…}}</code>. Para insertarlo directo, primero haz click en el campo de una tarjeta posterior y vuelve aquí.`;
    const v = (tok: string, val: unknown, cls = "") => `<button class="dt-v ${cls}" data-act="dt-ins" data-tok="${esc(tok)}" data-i="${i}" title="${esc(tok)}">${esc(typeof val === "string" && cls ? val : fmtVal(val, 90))}</button>`;
    let body = "";
    if (Array.isArray(d)) {
      const cols = columnsOf(d), rows = d.slice(0, 20);
      body = `<p class="dt-meta">${v(`{{steps.${ref}.length}}`, `${fmtN(d.length)} ${d.length === 1 ? "fila" : "filas"} en total`, "pill-v")} ${d.length > 20 ? `Se muestran las primeras 20.` : ""}</p>`;
      body += cols.length ? `<div class="dt-tablewrap"><table class="dt-table"><thead><tr><th scope="col">#</th>${cols.map(c => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((row, k) => `<tr><th scope="row">${k + 1}</th>${cols.map(c => `<td>${v(`{{steps.${ref}.${k}.${c}}}`, (row as Rec)?.[c])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
        : `<ul class="dt-kv">${rows.map((x, k) => `<li><span>elemento ${k + 1}</span>${v(`{{steps.${ref}.${k}}}`, x)}</li>`).join("")}</ul>`;
    } else if (d && typeof d === "object") {
      body = `<ul class="dt-kv">${leaves(d).map(([pth, x]) => `<li><span>${esc(pathLabel(pth))}</span>${v(`{{steps.${ref}.${pth.join(".")}}}`, x)}</li>`).join("") || "<li>(objeto vacío)</li>"}</ul>`;
    } else {
      body = `<pre class="dt-pre" tabindex="0">${esc(String(d))}</pre><p class="dt-meta">${v(`{{steps.${ref}}}`, "Usar este texto completo", "pill-v")}</p>`;
    }
    return `${stale}${headline}${rec.truncated ? `<p class="dt-trunc">${IC.warn}La salida es muy larga: aquí se ve recortada. En la ejecución real la tarjeta recibe el dato completo.</p>` : ""}
<div class="dt-bar"><p class="help dt-how">${how}</p><button class="btn sm" data-act="dt-copy" data-id="${esc(s.id)}">${IC.copy}Copiar todo</button></div>${body}`;
  }

  // ================================================================ guardar / cerrar
  function cleanStep(s: Step): Step {
    const c = JSON.parse(JSON.stringify(s)) as Step;
    if (c.pos !== undefined && !LZ.validPos(c.pos)) delete c.pos;          // una posición que no son números se descarta (es solo visual)
    return c;
  }
  function build(): FlowTemplate {
    const flows: Flow[] = doc.flows.map(f => ({ id: f.id, name: f.name.trim() || "Flujo", steps: f.steps.map(cleanStep), ...(f.onError && doc.flows.some(x => x.id === f.onError!.flow && x.id !== f.id) ? { onError: f.onError } : {}) }));
    const vars: Record<string, TemplateVar> = {};
    for (const v of doc.vars) {
      const tv: TemplateVar = { ...(v.extra ?? {}) };
      if (v.description.trim()) tv.description = v.description.trim();
      if (v.secret) { tv.secret = true; for (const c of ["tipo", "clase", "opciones", "de", "servicio", "mismaQue"] as const) delete tv[c]; } else if (v.def !== "") tv.default = v.def;      // una entrada secreta es siempre texto
      vars[v.name] = tv;
    }
    let id = base?.id;
    if (!id) { const ids = new Set(host.templates.map(t => t.id)); const b = slug(doc.name); id = b; let n = 2; while (ids.has(id)) id = `${b}-${n++}`; }
    const t = { ...(base ?? {}), schema: "pradera.flow/1", id, name: doc.name.trim(), version: base ? (base.version || 0) + 1 : 1, steps: [] } as FlowTemplate;
    if (doc.views?.length) t.views = doc.views; else delete t.views;
    if (doc.description.trim()) t.description = doc.description.trim(); else delete t.description;
    if (Object.keys(vars).length) t.vars = vars; else delete t.vars;
    if (doc.onError && flows.length > 1 && flows.some(x => x.id === doc.onError)) t.onError = { flow: doc.onError }; else delete t.onError;
    return withFlows(t, flows);
  }
  function save(thenClose = false) {
    if (pending) return;
    problems = computeProblems();
    const g = graves();
    if (g.length) {
      probsOpen = true; closeAfterSave = false; render();
      status(`No se puede guardar todavía: hay ${g.length} ${g.length === 1 ? "problema por resolver" : "problemas por resolver"} (lista abajo)`);
      (plistEl.querySelector("[data-act=prob]") as HTMLElement | null)?.focus();
      return;
    }
    pending = build(); closeAfterSave = thenClose; banner = null; closeAsk = null;
    status("Guardando…"); render();
    on.save(structuredClone(pending));
  }
  function requestClose(fromEscape: boolean) {
    if (isDirty()) closeAsk = "dirty";
    else if (fromEscape) closeAsk = "clean";
    else return close();
    renderBanner();
    (bannerEl.querySelector("button") as HTMLElement | null)?.focus();
  }
  function close() {
    if (closed) return; closed = true;
    cancelDrag?.(); clearTimeout(statusTimer); saveViewNow(); cancelAnimationFrame(mmRaf);
    life.abort();
    root.hidden = true; root.innerHTML = ""; root.classList.remove("ed-root");
    on.close();
  }

  // ================================================================ render
  function render() {
    problems = computeProblems();
    renderHead(); renderBanner(); renderTabs(); renderPalette();
    edEl.classList.toggle("pal-off", !palOpen || view !== "flow");
    edEl.classList.toggle("frm-on", formOpen && view === "flow" && stepIdx(sel) >= 0);
    if (view === "flow" && canvasEl.hidden) pendingScroll = true;          // al volver de «Entradas» se recupera el desplazamiento
    canvasEl.hidden = view !== "flow"; varsEl.hidden = view !== "vars";
    if (view === "flow") renderCanvas(); else { renderVars(); runbarEl.hidden = true; mmEl.hidden = true; }
    renderForm(); renderProblems();
  }
  function light() {
    problems = computeProblems();
    renderHead(); renderTabs();
    if (view === "flow") renderCanvas(); else updateVarsErrors();
    updateFormErrors(); renderProblems(); refreshCodeState();
  }
  function renderHead() {
    if (document.activeElement !== nameIn) nameIn.value = doc.name;
    if (document.activeElement !== descIn) descIn.value = doc.description;
    nameIn.classList.toggle("bad", !doc.name.trim());
    const g = graves().length, a = problems.length - g;
    const pb = $(".ed-pbtn");
    pb.className = `btn ed-pbtn ${g ? "bad" : a ? "warn" : "ok"}`;
    pb.innerHTML = g ? `${IC.warn}${g} ${g === 1 ? "problema" : "problemas"}` : a ? `${IC.warn}${a} ${a === 1 ? "aviso" : "avisos"}` : `${IC.ok}Sin problemas`;
    pb.setAttribute("aria-expanded", String(probsOpen));
    const sv = $<HTMLButtonElement>("[data-act=save]");
    sv.disabled = !!pending;
    sv.title = g ? `Resuelve ${g} ${g === 1 ? "problema" : "problemas"} para guardar (Ctrl+S muestra cuáles)` : "Guardar (Ctrl+S)";
    sv.classList.toggle("blocked", g > 0);
    $<HTMLButtonElement>("[data-act=undo]").disabled = !undoStack.length;
    $<HTMLButtonElement>("[data-act=redo]").disabled = !redoStack.length;
    renderTestBox();
    renderStatus();
  }
  function renderStatus() {
    const used = base ? host.bots.filter(b => b.template?.id === base!.id).length : 0;
    const dirty = isDirty();
    const def = pending ? "Guardando…" : dirty ? "Cambios sin guardar" : base ? `Guardada · versión ${base.version}${used ? ` · la ${used === 1 ? "usa 1 bot" : `usan ${used} bots`}` : ""}` : "Plantilla nueva, aún sin guardar";
    headStatus.innerHTML = `<span class="${statusMsg ? "msg" : dirty ? "dirty" : ""}">${esc(statusMsg || def)}</span>${statusUndo ? ` <button class="lnk" data-act="undo">Deshacer</button>` : ""}`;
  }
  function renderBanner() {
    const lf = flow(), lp = loopAsk ? pairOf(lf, loopAsk.eachId) : undefined;
    if (loopAsk && lp) {
      const inner = lp.e - lp.s - 1;
      bannerEl.hidden = false; bannerEl.className = "ed-banner ask";
      bannerEl.innerHTML = `<span>${IC.loop}<b>¿Qué quieres borrar del ciclo «${esc(lf.steps[lp.s].title)}»?</b> Un «Por cada fila» no puede quedar sin su «Fin del ciclo».</span><span class="ed-bacts"><button class="btn sm" data-act="loop-unwrap">Quitar solo el ciclo${inner ? ` (quedan sus ${inner} tarjetas)` : ""}</button><button class="btn sm danger" data-act="loop-all">Borrar el ciclo${inner ? ` y sus ${inner} tarjetas` : ""}</button><button class="btn sm" data-act="loop-cancel">Cancelar</button></span>`;
      return;
    }
    loopAsk = null;
    if (closeAsk) {
      bannerEl.hidden = false; bannerEl.className = "ed-banner ask";
      bannerEl.innerHTML = closeAsk === "dirty"
        ? `<span>${IC.warn}<b>Tienes cambios sin guardar.</b> ¿Qué hacemos con ellos?</span><span class="ed-bacts"><button class="btn sm pri" data-act="close-save">Guardar y cerrar</button><button class="btn sm danger" data-act="close-discard">Cerrar sin guardar</button><button class="btn sm" data-act="close-cancel">Seguir editando</button></span>`
        : `<span><b>¿Cerrar el editor?</b></span><span class="ed-bacts"><button class="btn sm pri" data-act="close-discard">Cerrar</button><button class="btn sm" data-act="close-cancel">Seguir editando</button></span>`;
    } else if (banner) {
      bannerEl.hidden = false; bannerEl.className = "ed-banner err";
      bannerEl.innerHTML = `<span>${IC.warn}<b>No se guardó:</b> ${esc(banner)} <small>Tu trabajo sigue aquí; corrige y vuelve a guardar.</small></span><button class="btn icon sm" data-act="banner-x" aria-label="Cerrar aviso">${IC.x}</button>`;
    } else { bannerEl.hidden = true; bannerEl.innerHTML = ""; }
  }
  /**
   * «Si este flujo falla»: el flujo de error PROPIO de cada flujo (Flow.onError). Si no se elige ninguno vale el de la plantilla
   * (se elige en Entradas). Solo aparece cuando la plantilla tiene más de un flujo: con uno solo no hay a quién llamar.
   */
  function renderErrBar() {
    const show = view === "flow" && doc.flows.length > 1;
    errBarEl.hidden = !show;
    if (!show) { errBarEl.innerHTML = ""; return; }
    const f = flow(), others = doc.flows.filter(x => x.id !== f.id), cur = f.onError?.flow && others.some(x => x.id === f.onError!.flow) ? f.onError.flow : "";
    const tplErr = doc.onError ? doc.flows.find(x => x.id === doc.onError) : undefined;
    const inherit = tplErr && tplErr.id !== f.id ? `El de la plantilla: «${tplErr.name || tplErr.id}»` : tplErr ? "El de la plantilla (es este mismo flujo: aquí no se usa)" : "El de la plantilla (ninguno: solo se avisa del error)";
    const chosen = others.find(x => x.id === (cur || (tplErr && tplErr.id !== f.id ? tplErr.id : "")));
    const noTrigger = chosen && (chosen.steps[0] as { trigger?: string } | undefined)?.trigger !== "error";
    errBarEl.innerHTML = `<label for="ed-errflow">Si este flujo falla, ejecutar</label>
<select id="ed-errflow" data-h="flowerr"><option value="" ${cur === "" ? "selected" : ""}>${esc(inherit)}</option>${others.map(x => `<option value="${esc(x.id)}" ${cur === x.id ? "selected" : ""}>${esc(x.name || x.id)}</option>`).join("")}</select>
<span class="ed-errhint">${noTrigger ? `${IC.warn}«${esc(chosen!.name || chosen!.id)}» no empieza con «Cuando falla otro flujo»: igual se ejecuta, pero {{trigger.error}} solo está disponible con ese disparador.` : `Recibe {{trigger.error}}, {{trigger.step}} y {{trigger.flow}}.`}</span>`;
  }
  function renderTabs() {
    renderErrBar();
    const a = document.activeElement as HTMLElement | null;
    if (a && tabsEl.contains(a) && a.tagName === "INPUT") return;           // no pisar el renombre en curso
    const fk = focusKey();
    const nv = doc.vars.length;
    const varIssues = problems.filter(p => p.varUid || p.fix).length;
    tabsEl.innerHTML = `
<button class="btn sm ed-paltog ${palOpen && view === "flow" ? "on" : ""}" data-act="pal-toggle" aria-pressed="${palOpen}" ${view !== "flow" ? "disabled" : ""}>${IC.cards}Tarjetas</button>
<div class="ed-tablist" role="tablist">
${doc.flows.map((f, i) => {
      const on = view === "flow" && i === fi, cnt = problems.filter(p => p.flow === i && p.sev === "grave").length;
      if (renaming === i) return `<input class="tb-ren" data-ren="${i}" value="${esc(f.name)}" aria-label="Nombre del flujo" maxlength="60">`;
      if (delAsk === i) return `<span class="tb-ask" role="alert">¿Eliminar el flujo «${esc(f.name)}» y sus ${f.steps.length} tarjetas? <button class="btn sm danger" data-act="tab-del-yes">Eliminar</button><button class="btn sm" data-act="tab-del-no">No</button></span>`;
      return `<div class="tb ${on ? "on" : ""}"><button role="tab" aria-selected="${on}" data-act="tab" data-i="${i}" title="Doble click para renombrar">${esc(f.name || "Sin nombre")}<small>${f.steps.length}</small>${cnt ? `<i class="cnt" aria-label="${cnt} problemas">${cnt}</i>` : ""}</button>${on ? `<button class="tb-x" data-act="tab-ren" data-i="${i}" aria-label="Renombrar el flujo «${esc(f.name)}»" title="Renombrar">${IC.edit}</button>${doc.flows.length > 1 ? `<button class="tb-x" data-act="tab-del" data-i="${i}" aria-label="Eliminar el flujo «${esc(f.name)}»" title="Eliminar flujo">${IC.trash}</button>` : ""}` : ""}</div>`;
    }).join("")}
<button class="btn sm tb-add" data-act="tab-add" title="Un flujo más que comparte las mismas entradas">${IC.plus}Flujo</button>
</div>
<button role="tab" aria-selected="${view === "vars"}" class="tb-vars ${view === "vars" ? "on" : ""}" data-act="view-vars">${IC.key}Entradas <small>${nv}</small>${varIssues ? `<i class="cnt">${varIssues}</i>` : ""}</button>`;
    restoreFocus(fk);
    const ren = tabsEl.querySelector<HTMLInputElement>(".tb-ren"); if (ren && document.activeElement !== ren) { ren.focus(); ren.select(); }
  }

  // ---------------------------------------------------------------- paleta
  function cardList(filter: string, withTriggers: boolean, act: string) {
    const q = fold(filter.trim());
    const html = GROUPS.map(g => {
      if (!withTriggers && g === "Disparadores") return "";
      const cs = CARDS.filter(c => c.group === g && (!q || fold(`${c.label} ${c.hint} ${c.group} ${synOf(c)}`).includes(q)));
      if (!cs.length) return "";
      return `<h4>${esc(g)}${g === "Disparadores" ? `<small>reemplaza el disparador</small>` : ""}</h4>` + cs.map(c =>
        `<button class="pl-card ${gcls(c)}" data-act="${act}" data-c="${CARDS.indexOf(c)}" title="${esc(c.hint)}"><span class="ic">${iconOf(c)}</span><span class="pl-t"><b>${esc(c.label)}</b><small>${esc(c.hint)}</small></span>${c.writes ? `<em title="Escribe o envía: pide confirmación al ejecutar">envía</em>` : ""}</button>`).join("");
    }).join("");
    return html || `<p class="empty sm">Ninguna tarjeta calza con «${esc(filter)}».</p>`;
  }
  function renderPalette() {
    if (!palEl.dataset.built) {
      palEl.dataset.built = "1";
      palEl.innerHTML = `<div class="pl-head"><b>Tarjetas</b><button class="btn icon sm pl-x" data-act="pal-toggle" aria-label="Ocultar tarjetas">${IC.x}</button></div>
<div class="pl-search">${IC.search}<input type="search" data-search="pal" placeholder="Buscar: pdf, correo, filtrar…" aria-label="Buscar tarjeta"></div>
<p class="pl-tip">Arrastra una tarjeta al flujo, o haz click para ponerla después de la seleccionada.</p>
<div class="pl-list"></div>`;
    }
    (palEl.querySelector(".pl-list") as HTMLElement).innerHTML = cardList(palQuery, true, "pal-card");
  }

  // ---------------------------------------------------------------- lienzo
  /** Nombre legible de la cuenta elegida en una tarjeta (vacío = la única de ese servicio). */
  function accName(ref: string, svc: string): string {
    const list = (host.accounts ?? []).filter(a => a.service === svc), hit = list.find(a => a.id === ref || a.name.toLowerCase() === ref.toLowerCase());
    return hit ? hit.name : ref ? `cuenta «${ref}» (no existe)` : list.length === 1 ? list[0].name : list.length ? "cuenta sin elegir" : "sin cuenta: créala en Tools y MCP";
  }
  function summary(s: Step, card?: CardDef): string {
    const r = R(s), g = (k: string) => { const v = getK(r, k); return v == null ? "" : typeof v === "string" ? v : JSON.stringify(v); };
    if (s.kind === "trigger") {
      const t = r.trigger;
      if (t === "cron") return cronLabel(g("cron"));
      if (t === "folder") return `${g("path") || "carpeta sin elegir"} · ${g("pattern") || "*"}`;
      if (t === "onSave") return `Archivos: ${g("glob") || "**/*"}`;
      if (t === "rss") return `${g("url") || "RSS sin elegir"} · cada ${g("every") || 15} min`;
      if (t === "email") return `${g("user") || "cuenta sin elegir"} · cada ${g("every") || 15} min`;
      if (t === "telegram") return `${accName(g("account"), "telegram")}${g("chat") ? ` · chat ${g("chat")}` : ""}${g("prefix") ? ` · empieza con «${g("prefix")}»` : ""}`;
      return card?.hint ?? "";
    }
    if (s.kind === "conn") { const sv = String(r.op ?? "").split(".")[0], svc = sv === "sheets" || sv === "drive" ? "google" : sv, key = ["text", "content", "rows", "title", "folder", "path", "database", "repo", "key", "prefix", "sheet"].find(k => g(k)); return `${accName(g("account"), svc)}${key ? " · " + oneLine(g(key), 70) : ""}`; }
    if (s.kind === "code") return `${CODE_LANG_LABEL[String(r.lang || "js")] ?? g("lang")}${r.mode === "each" ? " · por cada fila" : ""} · ${oneLine(g("code").replace(/^\s*(\/\/|#|rem)[^\n]*\n?/gim, "") || "sin código", 60)}`;
    if (s.kind === "localvideo") return oneLine(`${g("seconds") || "3,4"} s · ${g("prompt") || "sin movimiento"}`, 80);
    if (s.kind === "localimage") return oneLine(`${g("preset") === "custom" ? `${g("width") || "?"}x${g("height") || "?"}` : g("preset") || "9:16"} · ${g("prompt") || "sin descripción"}`, 80);
    if (s.kind === "var") return `${({ get: "Leer", set: "Guardar", add: "Sumar a", push: "Agregar a", delete: "Borrar" } as Rec)[g("op")] ?? g("op")} «${g("key") || "sin nombre"}»`;
    if (s.kind === "convert") return `${({ "csv-json": "CSV → JSON", "json-csv": "JSON → CSV", "xml-json": "XML → JSON", "yaml-json": "YAML → JSON", "json-yaml": "JSON → YAML" } as Rec)[g("op")] ?? g("op")}${g("file") ? ` · ${g("file")}` : ""}`;
    if (s.kind === "zip") return r.op === "unzip" ? `Abrir ${g("file") || "zip sin elegir"} en ${g("dest") || "carpeta sin elegir"}` : `Comprimir ${oneLine(g("sources").replace(/\s+/g, " ") || "sin elegir", 40)} en ${g("path") || "zip sin elegir"}`;
    if (s.kind === "sound") return r.op === "buscar" ? oneLine(`${g("q") || "sin búsqueda"} · ${({ cc0: "solo CC0", cualquiera: "cualquier licencia" } as Rec)[g("licencia")] ?? "uso comercial"}`, 80) : r.op === "descargar" ? `Bajar ${g("sonido") || g("url") || "sonido sin elegir"} → ${g("path") || "carpeta sin elegir"}` : `Créditos de ${g("carpeta") || "los archivos usados"}`;
    if (s.kind === "listen") return `${({ medir: "Medir", imagen: "Imagen de", transcribir: "Transcribir", resumen: "Resumen de", cortes: "Cortes a compás de", sincronia: "Sincronía de", planos: "Planos de", colocar: "Colocar efectos" } as Rec)[g("op")] ?? g("op")}${g("file") ? ` ${g("file")}` : g("path") ? ` → ${g("path")}` : ""}`;
    if (s.kind === "browser") { const ps = Array.isArray(r.pasos) ? (r.pasos as Array<Record<string, unknown>>) : []; return oneLine(`${g("perfil") || "sin perfil"} · ${ps.length} ${ps.length === 1 ? "paso" : "pasos"}${ps.some(p => p.op === "iniciar_sesion") ? " · inicia sesión" : ""} · ${ps.map(p => String(p.op)).join(" › ")}`, 90); }
    if (s.kind === "crypto") return `${({ hash: "Hash", hmac: "Firma HMAC", b64enc: "Base64 (codificar)", b64dec: "Base64 (decodificar)", encrypt: "Cifrar", decrypt: "Descifrar" } as Rec)[g("op")] ?? g("op")}${g("file") ? ` · ${g("file")}` : ""}`;
    if (s.kind === "program") return oneLine([g("program") || "programa sin elegir", ...(Array.isArray(r.args) ? r.args.map(String) : [])].join(" "), 80);
    if (s.kind === "db") { const db = g("connection") || "pradera"; return r.op === "query" || r.op === "exec" ? oneLine(g("sql") || "SQL sin escribir", 80) : `${g("table") || "tabla sin elegir"} · ${db === "pradera" ? "Base de Pradera" : db}`; }
    if (s.kind === "logic" && r.op === "each") return `Por cada fila de ${g("rows") || "(sin lista)"}`;
    if (s.kind === "logic" && r.op === "endEach") return g("value") ? `Junta ${g("value")}` : "Junta lo que dejó la tarjeta anterior";
    if (s.kind === "mcp") return [g("server") || "servidor sin elegir", g("tool")].filter(Boolean).join(" · ");
    if (s.kind === "logic") {
      if (r.op === "filter") { const cmp = cardOf(s)?.fields.find(f => f.key === "cmp")?.options?.find(o => o[0] === r.cmp)?.[1] ?? g("cmp"); return `${g("field") || "columna"} ${cmp} ${g("value")}`; }
      if (r.op === "aggregate") return `${({ sum: "Sumar", count: "Contar", avg: "Promediar", max: "Máximo de" } as Rec)[g("fn")] ?? g("fn")} ${g("field")}${g("by") ? ` por ${g("by")}` : ""}`;
      if (r.op === "wait") return `${(Number(r.ms) || 0) / 1000} segundos`;
      if (r.op === "call") return `Ejecuta «${doc.flows.find(x => x.id === r.flow)?.name ?? (g("flow") || "flujo sin elegir")}»`;
      if (r.op === "return") return g("value") ? `Devuelve ${g("value")}` : "Devuelve lo que dejó la tarjeta anterior";
      if (r.op === "sort") return `${g("rows")} por ${g("by") || "(columna)"} ${r.dir === "desc" ? "↓" : "↑"}`;
      if (r.op === "unique") return g("by") ? `Sin repetir ${g("by")}` : "Sin filas repetidas";
      if (r.op === "limit") return `${r.from === "last" ? "Últimas" : "Primeras"} ${g("count") || "todas"}`;
      if (r.op === "merge") return `${g("rows")} ${r.mode === "lookup" ? `⟷ ${g("with")} por ${g("on") || "(columna)"}` : `+ ${g("with")}`}`;
      if (r.op === "date") return r.action === "diff" ? `Tiempo entre ${g("value") || "ahora"} y ${g("to") || "ahora"}` : r.action === "format" ? `${g("value") || "ahora"} como ${g("format") || "fecha"}` : `${g("value") || "ahora"} ${Number(r.days) >= 0 ? "+" : "−"} ${Math.abs(Number(r.days) || 0)} días${Number(r.hours) ? ` y ${g("hours")} horas` : ""}`;
    }
    for (const k of ["prompt", "message", "url", "path", "expr", "messages", "uids", "rows", "table", "value", "content", "to", "user"]) { const v = g(k); if (v) return v; }
    return card?.hint ?? "";
  }
  function edgesOf(steps: Step[]) {
    const idx = new Map(steps.map((s, i) => [s.id, i] as const));
    const edges: Array<{ from: number; to: number; kind: "yes" | "no" | "go" | "err"; up: boolean; lane: number; label?: string }> = [];
    steps.forEach((s, i) => {
      const r = R(s);
      if (s.kind === "logic" && r.op === "if") {
        const t = idx.get(String(r.then ?? "")), e = idx.get(String(r.else ?? ""));
        if (t !== undefined && t !== i + 1) edges.push({ from: i, to: t, kind: "yes", up: true, lane: 0 });
        if (e !== undefined && e !== i + 1) edges.push({ from: i, to: e, kind: "no", up: false, lane: 0 });
      } else if (outsOf(s)) {
        outsOf(s)!.forEach((o, k) => { const t = typeof o.to === "string" ? idx.get(o.to) : undefined; if (t !== undefined && t !== i + 1) edges.push({ from: i, to: t, kind: o.kind, up: o.kind === "no" ? false : k % 2 === 0, lane: 0, label: o.label }); });
      } else if (typeof s.next === "string") { const t = idx.get(s.next); if (t !== undefined && t !== i + 1) edges.push({ from: i, to: t, kind: "go", up: false, lane: 0 }); }
      if (r.onError === "goto" && typeof r.onErrorTo === "string") { const t = idx.get(r.onErrorTo); if (t !== undefined) edges.push({ from: i, to: t, kind: "err", up: false, lane: 0, label: "Si falla" }); }
    });
    for (const up of [true, false]) {
      const lanes: Array<Array<[number, number]>> = [];
      for (const e of edges.filter(x => x.up === up).sort((a, b) => Math.abs(a.to - a.from) - Math.abs(b.to - b.from))) {
        const lo = Math.min(e.from, e.to), hi = Math.max(e.from, e.to);
        let l = 0; while (lanes[l]?.some(([a, b]) => lo < b && a < hi)) l++;
        (lanes[l] ??= []).push([lo, hi]); e.lane = l;
      }
    }
    return edges;
  }
  // ================================================================ lienzo libre: señales, zoom, posiciones
  const sigText = (i: LZ.Insignia) => i.estado === "nocorrio" ? "no corrió"
    : i.estado === "ok" ? `${LZ.duracionTexto(i.ms)}${i.fallas ? ` · falló ${i.fallas} de ${i.total}` : ""}`
    : `falló${i.total > 1 ? ` ${i.fallas} de ${i.total}` : ""}${i.ms ? ` · ${LZ.duracionTexto(i.ms)}` : ""}`;
  const sigTitle = (i: LZ.Insignia) => i.estado === "nocorrio" ? "No corrió en la ejecución que estás mirando (el flujo tomó otro camino o se detuvo antes)"
    : `${i.estado === "ok" ? "Terminó bien" : "Falló"} · tardó ${LZ.duracionTexto(i.ms)}${LZ.fallasTexto(i) ? ` · ${LZ.fallasTexto(i)}` : ""}`;
  /** Ejecuciones de ESTE flujo (de los bots que usan la plantilla, o del elegido), la que se mira y la insignia de cada tarjeta. */
  function signals() {
    const f = flow(), bots = botsUsing();
    const mine = (runBot ? bots.filter(b => b.id === runBot) : bots).flatMap(b => host.runs?.[b.id] ?? []).filter(r => r.template === base?.id) as LZ.RunLike[];
    const runs = LZ.runsDelFlujo(mine, [f.name, f.id], fi === 0);
    const ref = runs.find(r => r.id === runPick) ?? runs[0];
    return { runs, ref, ins: LZ.insigniasDe(f.steps.map(x => x.id), runs, { runId: runPick || undefined }) };
  }
  const viewKey = () => `${base?.id ?? "nueva"}|${flow().id}`;
  let pendingScroll = false, pinching = false;
  function saveViewNow() {
    clearTimeout(viewTimer); if (!viewFlow) return;
    const v = { ...VW, dir: lzDir }; views.set(viewFlow, v);
    try { on.view?.set(viewFlow, v); } catch { /* sin estado guardado */ }
  }
  const saveViewSoon = () => { clearTimeout(viewTimer); viewTimer = window.setTimeout(saveViewNow, 250); };
  function loadView() {
    if (viewFlow) saveViewNow();
    viewFlow = viewKey();
    const v = (views.get(viewFlow) ?? on.view?.get(viewFlow)) as (LZ.Vista & { dir?: string }) | undefined;
    if (LZ.vistaOk(v)) { VW = { z: LZ.clampZ(v.z), sx: Math.max(0, v.sx), sy: Math.max(0, v.sy) }; lzDir = v.dir === "h" ? "h" : "v"; }
    else { VW = { z: 1, sx: 0, sy: 0 }; lzDir = "v"; }
    pendingScroll = true;
  }
  function applyView() {
    stageEl.style.transform = VW.z === 1 ? "" : `scale(${VW.z})`;
    sizerEl.style.width = Math.ceil(worldW * VW.z) + "px"; sizerEl.style.height = Math.ceil(worldH * VW.z) + "px";
    if (pendingScroll) { pendingScroll = false; scrollEl.scrollLeft = VW.sx; scrollEl.scrollTop = VW.sy; }
  }
  function setView(v: LZ.Vista) { VW = v; pendingScroll = true; applyView(); renderLz(); renderMini(); saveViewSoon(); }
  const curView = (): LZ.Vista => ({ z: VW.z, sx: scrollEl.scrollLeft, sy: scrollEl.scrollTop });
  function setZoomAt(nz: number, cx = scrollEl.clientWidth / 2, cy = scrollEl.clientHeight / 2) { setView(LZ.zoomEn(curView(), nz, cx, cy)); }
  function fitToView() { setView(LZ.ajustar(LZ.cajaDe(P, W, NH), scrollEl.clientWidth, scrollEl.clientHeight, 80)); }
  function afterCanvas() { applyView(); renderLz(); renderMini(); renderRunBar(); paintLive(); }

  let lzHtml = "";
  function renderLz() {
    const z = Math.round(VW.z * 100), steps = flow().steps;
    const html = `<span class="lz-g" role="group" aria-label="Zoom">
<button class="btn icon sm" data-act="z-out" aria-label="Alejar" title="Alejar (Ctrl + rueda, o la tecla −)" ${VW.z <= LZ.ZMIN + 0.001 ? "disabled" : ""}>${IC.zout}</button>
<button class="btn sm lz-pct" data-act="z-100" aria-label="Zoom al ${z} por ciento: volver al 100 por ciento" title="Volver al 100 % (tecla 0)">${z} %</button>
<button class="btn icon sm" data-act="z-in" aria-label="Acercar" title="Acercar (Ctrl + rueda, o la tecla +)" ${VW.z >= LZ.ZMAX - 0.001 ? "disabled" : ""}>${IC.zin}</button>
<button class="btn sm" data-act="z-fit" title="Que todo el flujo quepa en la vista">${IC.fit}<span>Ajustar a la vista</span></button></span>
<span class="lz-g" role="group" aria-label="Orden visual">
<select data-ft="lzdir" aria-label="Dirección al ordenar" title="Hacia dónde avanza el flujo al ordenarlo"><option value="v" ${lzDir === "v" ? "selected" : ""}>Vertical ↓</option><option value="h" ${lzDir === "h" ? "selected" : ""}>Horizontal →</option></select>
<button class="btn sm" data-act="lz-tidy" title="Acomoda las tarjetas por capas siguiendo el orden y las ramas del flujo" ${steps.length < 2 ? "disabled" : ""}>${IC.tidy}<span>Ordenar</span></button>
<button class="btn sm" data-act="lz-flat" title="Borra las posiciones y vuelve a la línea recta de siempre" ${freeNow ? "" : "disabled"}>${IC.flat}<span>Quitar posiciones</span></button></span>
<span class="lz-hint">Mover una tarjeta solo cambia dónde se ve. El orden de ejecución se cambia con ◀ ▶ o Alt + flechas${freeNow ? "" : " (o arrastrando ⠿)"}.</span>`;
    if (html === lzHtml) return;
    const a = document.activeElement as HTMLElement | null;
    if (a && lzEl.contains(a) && a.tagName === "SELECT") return;
    const had = a && lzEl.contains(a) && a.dataset.act ? `[data-act="${a.dataset.act}"]` : "";
    lzHtml = html; lzEl.innerHTML = html;
    if (had) lzEl.querySelector<HTMLElement>(had)?.focus({ preventScroll: true });
  }

  let mmRaf = 0;
  function renderMini() {
    cancelAnimationFrame(mmRaf);
    mmRaf = requestAnimationFrame(() => {
      if (closed) return;
      const vw = scrollEl.clientWidth, vh = scrollEl.clientHeight;
      const big = worldW > 0 && (worldW * VW.z > vw + 2 || worldH * VW.z > vh + 2);
      mmEl.hidden = !(big && view === "flow");
      if (mmEl.hidden) return;
      const k = Math.min(170 / worldW, 110 / worldH);
      mmEl.style.width = Math.max(40, worldW * k) + "px"; mmEl.style.height = Math.max(28, worldH * k) + "px";
      const steps = flow().steps;
      mmEl.innerHTML = P.map((p, i) => `<i class="mm-n ${steps[i]?.id === sel ? "sel" : ""} ${curIns.get(steps[i]?.id)?.estado === "error" ? "err" : ""}" style="left:${p.x * k}px;top:${p.y * k}px;width:${W * k}px;height:${NH * k}px"></i>`).join("")
        + `<b class="mm-v" style="left:${scrollEl.scrollLeft / VW.z * k}px;top:${scrollEl.scrollTop / VW.z * k}px;width:${Math.min(worldW, vw / VW.z) * k}px;height:${Math.min(worldH, vh / VW.z) * k}px"></b>`;
      mmEl.dataset.k = String(k);
    });
  }

  // ---- encabezado del flujo: resumen de la última ejecución y de qué bot/ejecución se pintan las señales
  let runbarHtml = "", runbarForce = false;
  function renderRunBar() {
    const bots = botsUsing();
    if (view !== "flow" || !base || !bots.length) { runbarEl.hidden = true; runbarHtml = ""; return; }
    const { runs, ref } = signals(), now = Date.now();
    const opt = (v: string, l: string, cur: string) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
    const sum = ref ? LZ.resumenRun(ref, now, ref === runs[0]) : null, bad = !!sum && (!!sum.fallo || ref!.ok === false);
    const liveTxt = [...live].map(([bid, sid]) => {
      const b = bots.find(x => x.id === bid), act = [...(activas.get(bid) ?? [])].map(([id, rama]) => { const st = flow().steps.find(x => x.id === id); return st ? `«${st.title || st.id}»${rama ? ` (rama ${rama})` : ""}` : ""; }).filter(Boolean);
      const st = flow().steps.find(x => x.id === sid), que = act.length ? act.join(" y ") : st ? `«${st.title || st.id}»` : "";
      return `${b?.name ?? "Un bot"} está ejecutando esta plantilla${que ? `: ${que}` : ""}`;
    }).join(" · ");
    const html = `<span class="rb-sum ${bad ? "bad" : sum ? "ok" : ""}">${sum ? `${bad ? IC.warn : IC.ok}<span>${esc(sum.texto)}</span>` : `${IC.eye}<span>Sin ejecuciones de «${esc(flow().name)}» todavía: cuando un bot la ejecute verás aquí, y sobre las tarjetas, si algo falla.</span>`}</span>
${liveTxt ? `<span class="rb-live"><i class="spin" aria-hidden="true"></i>${esc(liveTxt)}</span>` : ""}
<label class="rb-sel"><span>Señales de</span><select data-ft="runbot" aria-label="De qué bot se pintan las señales">${opt("", "todos los bots", runBot)}${bots.map(b => opt(b.id, b.name, runBot)).join("")}</select></label>
${runBot && runs.length ? `<label class="rb-sel"><span>ejecución</span><select data-ft="runpick" aria-label="Qué ejecución se pinta">${opt("", "la última", runPick)}${runs.slice(0, 15).map(r => opt(r.id, `${LZ.haceTexto(r.at, now)} · ${r.ajusteEditorial ? "montaje pendiente de ajustes" : r.steps.some(x => x.status === "error") || r.ok === false ? "falló" : "bien"}`, runPick)).join("")}</select></label>` : ""}`;
    runbarEl.hidden = false;
    if (html === runbarHtml) return;
    const a = document.activeElement as HTMLElement | null, inside = !!a && runbarEl.contains(a);
    if (inside && a!.tagName === "SELECT" && !runbarForce) return;
    runbarForce = false; runbarHtml = html; runbarEl.innerHTML = html;
    if (inside && a!.dataset.ft) runbarEl.querySelector<HTMLElement>(`[data-ft="${a!.dataset.ft}"]`)?.focus({ preventScroll: true });
  }
  function paintLive() {
    const cur = new Set<string>();
    for (const [bid, sid] of live) { const a = activas.get(bid); if (a?.size) for (const id of a.keys()) cur.add(id); else if (sid) cur.add(sid); }
    stageEl.querySelectorAll<HTMLElement>(".ed-node").forEach(n => n.classList.toggle("live", cur.has(n.dataset.id ?? "")));
    stageEl.querySelectorAll<HTMLElement>(".ed-lane").forEach(n => n.classList.toggle("live", (n.dataset.ids ?? "").split(" ").some(id => cur.has(id))));   // el carril de una rama activa también se enciende
  }
  function syncLive() {
    const run = new Set(host.running ?? []), mine = botsUsing();
    for (const b of mine) { if (run.has(b.id) && !live.has(b.id)) live.set(b.id, ""); if (!run.has(b.id) && live.has(b.id)) { live.delete(b.id); activas.delete(b.id); } }
    for (const id of [...live.keys()]) if (!mine.some(b => b.id === id)) { live.delete(id); activas.delete(id); }
  }
  function askRuns() { for (const b of botsUsing()) on.loadRuns?.(b.id); }

  // ---- posiciones
  /** Primera vez que se mueve una tarjeta: todas pasan a tener su posición de ahora (así ninguna salta). */
  function materialize(f: Flow) { if (LZ.hasFree(f.steps)) return; f.steps.forEach((s, i) => { if (P[i]) s.pos = { x: P[i].x, y: P[i].y }; }); }
  /** En el lienzo libre una tarjeta nueva necesita sitio: donde se soltó, o junto a la anterior sin pisar a nadie. */
  function placeNew(f: Flow, news: Step[], at: number, where?: LZ.Pos) {
    const rest = f.steps.filter(x => !news.includes(x)); if (!LZ.hasFree(rest)) return;
    const ps = LZ.posicionesLibres(rest, lzDir), prev = ps[at - 1] ?? ps[ps.length - 1] ?? { x: LZ.MARGIN_X, y: LZ.MARGIN_Y };
    news.forEach((s, k) => {
      const want = where ? { x: where.x + k * 40, y: where.y + k * 60 } : lzDir === "v" ? { x: prev.x, y: prev.y + LZ.LAYOUT_H + 70 } : { x: prev.x + W + 80, y: prev.y };
      s.pos = LZ.freeSpot(ps, want, lzDir); ps.push(s.pos);
    });
  }
  function tidy() {
    const f = flow(); if (f.steps.length < 2) return;
    const ps = LZ.autoLayout(f.steps, lzDir);
    mutate(() => { f.steps.forEach((s, i) => { s.pos = ps[i]; }); msel.clear(); });
    fitToView();
    status(`Tarjetas ordenadas ${lzDir === "v" ? "de arriba hacia abajo" : "de izquierda a derecha"} · el orden de ejecución no cambió`, true);
  }
  function clearPos() {
    const f = flow(); if (!f.steps.some(s => s.pos !== undefined)) return;
    mutate(() => { f.steps.forEach(s => { delete s.pos; }); msel.clear(); });
    setView({ z: VW.z, sx: 0, sy: 0 });
    status("Posiciones quitadas: las tarjetas vuelven a la línea recta, en el mismo orden de ejecución", true);
  }
  /** Mover con el teclado (flechas; Mayús = paso grande). Se junta en un solo «deshacer» mientras se sigue pulsando. */
  function nudge(ids: string[], dx: number, dy: number, key: string) {
    const f = flow();
    mutate(() => {
      materialize(f);
      for (const id of ids) { const i = stepIdx(id), s = f.steps[i]; if (!s) continue; const cur = LZ.validPos(s.pos) ? s.pos : P[i]; s.pos = LZ.clampPos({ x: cur.x + dx, y: cur.y + dy }); }
    }, key, "light");
    status(`${ids.length > 1 ? `${ids.length} tarjetas movidas` : "Tarjeta movida"} (solo en el lienzo: el orden de ejecución no cambia)`);
  }
  function toggleMsel(id: string) {
    if (!msel.size && sel && sel !== id) msel.add(sel);
    if (msel.has(id)) msel.delete(id); else msel.add(id);
    renderCanvas();
    status(msel.size > 1 ? `${msel.size} tarjetas seleccionadas: arrastra una y se mueven todas` : msel.size === 1 ? "1 tarjeta seleccionada" : "Sin selección múltiple");
    focusNode(id);
  }
  const wireHead = (Wd: number, H: number) => `<svg class="ed-wires" width="${Wd}" height="${H}" viewBox="0 0 ${Wd} ${H}" aria-hidden="true"><defs>
${["yes", "no", "go", "loop", "seq", "err", "fail"].map(k => `<marker id="ed-ar-${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" class="ar-${k}"/></marker>`).join("")}</defs>`;
  /** Capa de conexiones del lienzo libre: curvas SVG entre las tarjetas donde estén, con sus etiquetas y los «+» para insertar. */
  function freeLayer(steps: Step[], ps: LZ.Pos[], ins: Map<string, LZ.Insignia>, li = loopInfo(steps), levels = Math.max(0, ...li.pairs.map(p => p.depth + 1))) {
    const ed = LZ.stepEdges(steps), fail = LZ.aristasConFalla(ed, steps.map(x => x.id), ins);
    let svg = wireHead(Math.max(worldW, 1), Math.max(worldH, 1)), labels = "", plus = "", boxes = "";
    for (const p of li.pairs) {                    // el marco de cada ciclo envuelve a sus tarjetas, estén donde estén
      const k = levels - 1 - p.depth, b = LZ.cajaDe(ps.slice(p.s, p.e + 1), W, NH), pad = 18 + k * 8, list = String(R(steps[p.s]).rows ?? "").trim(), inner = p.e - p.s - 1;
      boxes += `<div class="ed-loop d${p.depth % 3}" style="left:${Math.max(0, b.x - pad)}px;top:${Math.max(0, b.y - pad - 14)}px;width:${b.w + pad * 2}px;height:${b.h + pad * 2 + 14}px" aria-hidden="true"><span class="lp-lab">${IC.loop}Se repite por cada fila de <code>${esc(oneLine(list || "(elige la lista)", 40))}</code><i>${inner} ${inner === 1 ? "tarjeta" : "tarjetas"} adentro</i></span></div>`;
    }
    for (const c of LZ.carriles(steps)) {          // un carril por rama de un «En paralelo»: caja con el nombre de la rama, editable
      const b = LZ.cajaDe(c.indices.map(i => ps[i]).filter(Boolean), W, NH), pad = 16, pt = steps.find(x => x.id === c.paralelo);
      boxes += `<div class="ed-lane ${lzDir}" data-ids="${esc(c.ids.join(" "))}" style="left:${Math.max(0, b.x - pad)}px;top:${Math.max(0, b.y - pad - 30)}px;width:${b.w + pad * 2}px;height:${b.h + pad * 2 + 30}px"><input class="ln-in" type="text" data-lane="${esc(c.paralelo)}" data-k="${c.idx}" value="${esc(c.label)}" size="${Math.max(6, Math.min(24, c.label.length + 1))}" maxlength="40" spellcheck="false" aria-label="Nombre de la rama ${c.idx + 1} de «${esc(pt?.title || c.paralelo)}»" title="Nombre de la rama (se corre a la vez que las demás ramas)"></div>`;
    }
    ed.forEach((e, k) => {
      const a = ps[e.from], b = ps[e.to]; if (!a || !b) return;
      const bad = fail.has(k), t = LZ.edgePath(a, b, W, NH, LZ.edgeOffset(e.kind));
      svg += `<path class="wire w-${e.kind} ${bad ? "w-fail" : ""}" d="${t.d}" marker-end="url(#ed-ar-${bad ? "fail" : e.kind})"/>`;
      const lab = bad ? "falló aquí" : e.kind === "seq" ? "" : e.kind === "loop" ? "↺ siguiente fila" : e.label ?? "";
      if (lab) labels += `<span class="ed-lab l-${bad ? "fail" : e.kind}" style="left:${t.mid.x}px;top:${t.mid.y}px">${esc(oneLine(lab, 22))}</span>`;
      if (e.kind === "seq" && e.to === e.from + 1 && !bad) plus += `<div class="ed-fplus" style="left:${t.mid.x}px;top:${t.mid.y}px"><button data-act="plus" data-at="${e.to}" aria-label="Agregar una tarjeta entre ${e.from + 1} y ${e.to + 1}" title="Agregar tarjeta aquí">${IC.plus}</button></div>`;
    });
    const last = ps[steps.length - 1];
    if (last) plus += `<div class="ed-fplus tail" style="left:${lzDir === "v" ? last.x + W / 2 : last.x + W + 44}px;top:${lzDir === "v" ? last.y + NH + 40 : last.y + NH / 2}px"><button data-act="plus" data-at="${steps.length}" aria-label="Agregar una tarjeta al final" title="Agregar tarjeta al final">${IC.plus}</button></div>`;
    return { svg: svg + "</svg>", labels, plus, boxes };
  }
  /** Mientras se arrastra: solo se vuelven a trazar las conexiones (las tarjetas se mueven directo en el DOM). */
  function redrawFree() {
    const layer = stageEl.querySelector<HTMLElement>(".ed-fl"); if (!layer) return;
    const f = flow(); P = LZ.posicionesLibres(f.steps, lzDir);
    const fw = freeLayer(f.steps, P, curIns); layer.innerHTML = fw.boxes + fw.svg + fw.labels + fw.plus;
  }

  function renderCanvas() {
    const f = flow(), steps = f.steps, n = steps.length;
    const fk = focusKey();
    const free = LZ.modoLibre(steps); freeNow = free;
    if (viewFlow !== viewKey()) loadView();
    const edges = free ? [] : edgesOf(steps);
    const tr = tests.get(f.id), sg = sigsOf(f), busy = testing?.flowId === f.id;
    const sig = signals(); curIns = sig.ins;
    const ins = sig.ins, failTo = (i: number) => ins.get(steps[i]?.id)?.estado === "error";
    NH = NODE_H + (tr || busy ? 30 : 0);
    const lanesUp = Math.max(0, ...edges.filter(e => e.up).map(e => e.lane + 1));
    const lanesDn = Math.max(0, ...edges.filter(e => !e.up).map(e => e.lane + 1));
    const li = loopInfo(steps), levels = Math.max(0, ...li.pairs.map(p => p.depth + 1));
    const loopTop = levels ? 30 + (levels - 1) * 16 : 0, loopBot = levels ? 30 + (levels - 1) * 12 : 0;
    const top = 40 + lanesUp * LANE + (lanesUp ? 18 : 0) + loopTop;
    P = free ? LZ.posicionesLibres(steps, lzDir) : steps.map((_, i) => ({ x: nodeX(i), y: top }));
    const bb = LZ.cajaDe(P, W, NH);
    const H = free ? bb.y + bb.h + 220 : top + NH + 46 + lanesDn * LANE + (lanesDn ? 18 : 0) + loopBot;
    const Wd = free ? bb.x + bb.w + 260 : nodeX(n) + 90;
    worldW = Wd; worldH = H;
    stageEl.style.width = Wd + "px"; stageEl.style.height = H + "px";
    scrollEl.setAttribute("aria-label", free
      ? `Flujo «${f.name}»: ${n} tarjetas en el lienzo libre. Las flechas mueven la tarjeta enfocada (Mayús = paso grande); Tab pasa a la siguiente. Moverlas no cambia el orden de ejecución.`
      : `Flujo «${f.name}»: ${n} tarjetas en orden. Flechas izquierda y derecha para moverte entre tarjetas; Ctrl con las flechas la mueve en el lienzo.`);
    const titleOf = (id: unknown) => { const t = steps.find(s => s.id === id); return t ? t.title || t.id : null; };

    let svg = "", labels = "", boxes = "", fplus = "";
    if (free) { const fw = freeLayer(steps, P, ins, li, levels); svg = fw.svg; labels = fw.labels; boxes = fw.boxes; fplus = fw.plus; }
    else {
    svg = wireHead(Wd, H);
    for (const p of li.pairs) {                    // contenedor del ciclo (los externos primero, quedan detrás)
      const k = levels - 1 - p.depth, x0 = nodeX(p.s) - 16 - k * 6, x1 = nodeX(p.e) + W + 16 + k * 6;
      const y0 = top - 30 - k * 16, y1 = top + NH + 28 + k * 12, each = steps[p.s];
      const list = String(R(each).rows ?? "").trim();
      boxes += `<div class="ed-loop d${p.depth % 3}" style="left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px" aria-hidden="true"><span class="lp-lab">${IC.loop}Se repite por cada fila de <code>${esc(oneLine(list || "(elige la lista)", 40))}</code><i>${p.e - p.s - 1} ${p.e - p.s - 1 === 1 ? "tarjeta" : "tarjetas"} adentro</i></span></div>`;
      const ry = y1 - 10, ax = nodeX(p.e) + W / 2, bx = nodeX(p.s) + W / 2;
      svg += `<path class="wire w-loop" d="M${ax} ${top + NH} V${ry} H${bx} V${top + NH + 2}" marker-end="url(#ed-ar-loop)"/>`;
      labels += `<span class="ed-lab l-loop" style="left:${(ax + bx) / 2}px;top:${ry}px">↺ siguiente fila</span>`;
    }
    for (const e of edges) {
      const x1 = nodeX(e.from) + (e.to > e.from ? W * 0.72 : W * 0.28), x2 = nodeX(e.to) + (e.to > e.from ? W * 0.28 : W * 0.72);
      const y = e.up ? top : top + NH, h = 30 + e.lane * LANE, py = e.up ? y - h * 1.33 : y + h * 1.33;
      const bad = failTo(e.to) && ins.get(steps[e.from].id)?.estado !== undefined && ins.get(steps[e.from].id)?.estado !== "nocorrio";
      svg += `<path class="wire w-${e.kind} ${bad ? "w-fail" : ""}" d="M${x1} ${y} C${x1} ${py}, ${x2} ${py}, ${x2} ${y}" marker-end="url(#ed-ar-${bad ? "fail" : e.kind})"/>`;
      const ly = e.up ? y - h : y + h;
      labels += `<span class="ed-lab l-${e.kind}" style="left:${(x1 + x2) / 2}px;top:${ly}px">${esc(e.label ? oneLine(e.label, 22) : e.kind === "yes" ? "Sí" : e.kind === "no" ? "No" : "ir a")} → ${esc(titleOf(steps[e.to].id))}</span>`;
    }
    svg += "</svg>";
    }

    let html = "";
    const dirEf = free ? lzDir : "h";                                // dónde cae cada manija: con capas hacia abajo (v) las ramas van a los lados; en fila (h) arriba y abajo
    const lado: Record<LO.Dir, string> = dirEf === "h" ? { fwd: "r", back: "l", up: "t", down: "b" } : { fwd: "b", back: "t", up: "l", down: "r" };
    const manijas = (s: Step, i: number) => {
      const t = s.title || s.id, ds: LO.Dir[] = i === 0 ? ["fwd"] : ["back", "fwd", "up", "down"];
      const txt = (d: LO.Dir): string => d === "fwd" ? `Agregar una tarjeta DESPUÉS de «${t}», en su camino`
        : d === "back" ? `Agregar una tarjeta ANTES de «${t}»: la anterior apunta a la nueva y la nueva a esta`
        : `Agregar una rama en paralelo ${dirEf === "h" ? (d === "up" ? "arriba" : "abajo") : (d === "up" ? "a la izquierda" : "a la derecha")} de «${t}»`;
      return `<span class="nd-adds" role="group" aria-label="Agregar tarjetas alrededor de «${esc(t)}»">${ds.map(d => `<button type="button" class="nd-add at-${lado[d]} k-${d}" data-act="add-dir" data-id="${esc(s.id)}" data-d="${d}" aria-label="${esc(txt(d))}" title="${esc(txt(d))}">${IC.plus}</button>`).join("")}</span>`;
    };
    steps.forEach((s, i) => {
      const r = R(s), card = cardOf(s), trig = i === 0, isIf = s.kind === "logic" && r.op === "if";
      const pr = stepProblems(s.id), bad = pr.some(p => p.sev === "grave");
      const out = typeof r.saveAs === "string" && r.saveAs ? r.saveAs : "";
      const rs = tr ? resOf(f, s.id, sg) : null, rec = rs?.rec;
      const resCls = busy ? "busy" : !rs ? "" : !rec ? "none" : rec.skipped ? "skip" : rec.status === "error" ? "err" : "ok";
      const turns = rs && rs.turns > 1 ? ` · ${rs.turns} vueltas` : "";
      const resTxt = busy ? "probando…" : !rs ? "" : !rec ? (rs.outside ? "fuera de la prueba" : "no se alcanzó") : rec.skipped ? `no se ejecutó (escribe)${turns}` : rec.status === "error" ? dataSummary(rec) + turns : `${fmtN(rec.ms)} ms · ${dataSummary(rec)}${turns}`;
      const resIc = resCls === "ok" ? IC.ok : resCls === "err" ? IC.warn : resCls === "skip" ? IC.skip : "";
      const stl = !!rs?.stale && !busy;
      const res = resCls ? `<span class="nd-res r-${resCls} ${stl ? "stale" : ""}" title="${esc(resTxt)}${stl ? " · desactualizado" : ""}">${resCls === "busy" ? `<span class="spin" aria-hidden="true"></span>` : resIc}<span>${esc(resTxt)}</span>${stl ? `<i>desactualizado</i>` : ""}</span>` : "";
      const outs = outsOf(s), brTo = (o: Out) => (o.to === null ? "terminar" : o.to === undefined ? "la siguiente" : titleOf(o.to) ?? "(no existe)");
      const branch = isIf ? `<span class="nd-br yes"><i>Sí</i> → ${esc(titleOf(r.then) ?? "terminar")}</span><span class="nd-br no"><i>No</i> → ${esc(titleOf(r.else) ?? "terminar")}</span>`
        : outs ? outs.slice(0, outs.length > 3 ? 2 : 3).map(o => `<span class="nd-br ${o.kind}" title="${esc(o.label)} → ${esc(brTo(o))}"><i>${esc(oneLine(o.label, 16))}</i> → ${esc(brTo(o))}</span>`).join("") + (outs.length > 3 ? `<span class="nd-br more">+ ${outs.length - 2} salidas más (ábrela para verlas)</span>` : "")
        : `<span class="nd-sum">${esc(oneLine(summary(s, card)))}</span>`;
      const sgn = ins.get(s.id);
      html += `<div class="ed-node ${gcls(card)} ${trig ? "trig" : ""} ${isIf ? "if" : ""} ${outs ? "sw" : ""} ${sel === s.id ? "sel" : ""} ${msel.has(s.id) ? "msel" : ""} ${bad ? "bad" : pr.length ? "warn" : ""} ${pr.some(p => p.msg.includes("nunca se ejecuta")) ? "dead" : ""} ${sgn ? "sg-" + sgn.estado : ""}" data-id="${esc(s.id)}" style="left:${P[i].x}px;top:${P[i].y}px;width:${W}px;height:${NH}px">
<button class="nd-hit" data-act="node" data-id="${esc(s.id)}" aria-pressed="${sel === s.id}" ${sgn?.estado === "error" ? `aria-describedby="tip-${esc(s.id)}"` : ""} aria-label="Tarjeta ${i + 1} de ${n}: ${esc(s.title)} (${esc(card?.label ?? s.kind)})${pr.length ? `, ${pr.length} problemas` : ""}${resTxt ? `. Prueba: ${esc(resTxt)}${rs?.stale ? ", desactualizada" : ""}` : ""}${sgn ? `. Última ejecución: ${esc(sigText(sgn))}${sgn.estado === "error" && sgn.error ? ` (${esc(oneLine(sgn.error, 120))})` : ""}` : ""}${msel.has(s.id) ? ". Seleccionada junto con otras" : ""}. Enter para configurar${trig ? ", flechas con Ctrl para moverla en el lienzo" : ", flechas con Ctrl para moverla en el lienzo, Alt+flechas para cambiar su orden de ejecución, Supr para eliminar"}.">
  <span class="nd-top"><span class="ic">${iconOf(card)}</span><span class="nd-kind">${trig ? "Disparador · " : ""}${esc(card?.label ?? s.kind)}</span></span>
  <b class="nd-title">${esc(s.title || "Sin título")}</b>
  ${branch}
  <span class="nd-foot">${out ? `<span class="chip-out" title="Las tarjetas siguientes lo usan como {{steps.${esc(out)}}}">→ ${esc(out)}</span>` : ""}${s.writes ? `<span class="chip-w" title="Escribe o envía: pide confirmación al ejecutar">envía</span>` : ""}${s.next === null ? `<span class="chip-end" title="El flujo termina después de esta tarjeta">${IC.stop}fin</span>` : ""}${s.retries ? `<span class="chip-r" title="Reintentos si falla">↻${s.retries}</span>` : ""}${pr.length ? `<span class="chip-p ${bad ? "bad" : ""}">${IC.warn}${pr.length}</span>` : ""}</span>
  ${res}
</button>
${sgn ? `<span class="nd-sig s-${sgn.estado}" aria-hidden="true" title="${esc(sigTitle(sgn))}">${sgn.estado === "error" ? IC.warn : sgn.estado === "ok" ? IC.ok : IC.skip}<span>${esc(sigText(sgn))}</span></span>` : ""}<span class="nd-live" aria-hidden="true"><i class="spin"></i>en curso</span>
${sgn?.estado === "error" ? `<span class="nd-tip" role="tooltip" id="tip-${esc(s.id)}"><b>Falló en la última ejecución</b>${esc(oneLine(sgn.error ?? "sin detalle", 260))}</span>` : ""}
${trig ? "" : `<span class="nd-tools">${free ? "" : `<span class="nd-grip" data-grip="${esc(s.id)}" title="Arrastra para cambiar el ORDEN de ejecución (arrastrar la tarjeta solo la mueve en el lienzo)" aria-hidden="true">${IC.grip}</span>`}<button data-act="n-left" data-id="${esc(s.id)}" aria-label="Ejecutar una posición antes" title="Ejecutar una posición antes (cambia el orden)" ${i <= 1 ? "disabled" : ""}>${IC.left}</button><button data-act="n-right" data-id="${esc(s.id)}" aria-label="Ejecutar una posición después" title="Ejecutar una posición después (cambia el orden)" ${i >= n - 1 ? "disabled" : ""}>${IC.right}</button>${on.test ? `<button data-act="test-upto" data-id="${esc(s.id)}" aria-label="Probar hasta aquí" title="Probar hasta aquí" ${testing ? "disabled" : ""}>${IC.play}</button>` : ""}<button data-act="n-dup" data-id="${esc(s.id)}" aria-label="Duplicar tarjeta" title="Duplicar">${IC.copy}</button><button data-act="n-del" data-id="${esc(s.id)}" aria-label="Eliminar tarjeta" title="Eliminar (Supr)">${IC.trash}</button></span>`}
${manijas(s, i)}
</div>`;
      // conector hacia la siguiente (en el lienzo libre las conexiones son las curvas SVG de arriba)
      if (!free) { const cy = top + NH / 2, cx = nodeX(i) + W;
      if (i < n - 1) {
        const nx = steps[i + 1].id; let mode = "flow", lab = "";
        if (isIf) { const y = r.then === nx, no = r.else === nx; mode = y || no ? "flow" : "weak"; lab = y && no ? "Sí / No" : y ? "Sí" : no ? "No" : ""; }
        else if (outs) mode = outs.some(o => o.to === undefined || o.to === nx) ? "flow" : "weak";
        else if (s.kind === "logic" && r.op === "return") mode = "end";
        else if (s.next === null) mode = "end";
        else if (typeof s.next === "string" && s.next !== nx) mode = "weak";
        const inLoop = loopsAround(li.pairs, i + 1).pop();
        const cFail = ins.get(s.id) !== undefined && ins.get(s.id)!.estado !== "nocorrio" && failTo(i + 1);
        html += `<div class="ed-con c-${mode} ${inLoop ? "in-loop" : ""} ${cFail ? "c-fail" : ""}" style="left:${cx}px;top:${cy}px;width:${G}px">${lab ? `<span class="c-lab ${lab === "No" ? "no" : "yes"}">${lab}</span>` : ""}<button data-act="plus" data-at="${i + 1}" aria-label="Agregar una tarjeta entre ${i + 1} y ${i + 2}${inLoop ? `, dentro del ciclo «${esc(steps[inLoop.s].title)}»` : ""}" title="${inLoop ? `Agregar dentro del ciclo «${esc(steps[inLoop.s].title)}»` : "Agregar tarjeta aquí"}">${IC.plus}</button></div>`;
      } else {
        html += `<div class="ed-con c-tail" style="left:${cx}px;top:${cy}px;width:${G + 20}px"><button data-act="plus" data-at="${n}" aria-label="Agregar una tarjeta al final" title="Agregar tarjeta al final">${IC.plus}</button></div>`;
      } }
    });
    if (n < 2 && !free) html += `<div class="ed-emptyhint" style="left:${nodeX(1) + 40}px;top:${top + 18}px">Arrastra aquí una tarjeta de la izquierda<br><small>o usa el botón + para elegir la siguiente acción</small></div>`;
    stageEl.innerHTML = (free ? `<div class="ed-fl">${boxes}${svg}${labels}${fplus}</div>` : boxes + svg + labels) + html + `<div class="ed-marquee" hidden></div><div class="ed-drop" hidden></div>`;
    restoreFocus(fk);
    afterCanvas();
  }

  // ---------------------------------------------------------------- formulario de la tarjeta
  function fieldHtml(s: Step, fd: Field, i: number): string {
    const r = R(s), v = getK(r, fd.key), id = `fm-${fd.key.replace(/\W/g, "-")}`;
    const req = fd.required ? `<span class="req" aria-hidden="true">*</span>` : "";
    const lab = `<label class="fm-l" for="${id}">${esc(fd.label)}${req}</label>`;
    const help = fd.help ? `<p class="fm-help">${esc(fd.help)}</p>` : "";
    const err = `<p class="fm-err" id="${id}-e" data-err="${esc(fd.key)}" hidden></p>`;
    const common = `id="${id}" data-f="${esc(fd.key)}" data-ft="${fd.type}" ${fd.required ? `aria-required="true"` : ""} aria-describedby="${id}-e"`;
    const sv = typeof v === "string" ? v : v == null ? "" : String(v);
    const ph = fd.placeholder ? `placeholder="${esc(fd.placeholder)}"` : "";
    const insBtn = `<button class="fm-ins" type="button" data-act="ins" data-k="${esc(fd.key)}" aria-label="Insertar un dato en «${esc(fd.label)}»" title="Insertar dato: entradas, resultados anteriores, fechas…">{ }</button>`;
    let ctl = "";
    const opt = (val: string, label: string, cur: string) => `<option value="${esc(val)}" ${val === cur ? "selected" : ""}>${esc(label)}</option>`;
    switch (fd.type) {
      case "text": {
        const cs = colSuggest(s, fd, i);
        ctl = `<div class="fm-in"><input type="text" ${common} value="${esc(sv)}" ${ph} spellcheck="false" ${cs?.cols.length ? `list="dl-${id}"` : ""}>${insBtn}</div>${cs ? cs.cols.length
          ? `<datalist id="dl-${id}">${cs.cols.map(c => `<option value="${esc(c)}">`).join("")}</datalist><div class="fm-cols" role="group" aria-label="Columnas reales de «${esc(cs.from)}»"><small>Columnas de «${esc(cs.from)}»${cs.stale ? " (prueba desactualizada)" : ""}:</small>${cs.cols.map(c => `<button type="button" class="chip-col ${c === sv ? "on" : ""}" data-act="col" data-k="${esc(fd.key)}" data-v="${esc(c)}" aria-pressed="${c === sv}">${esc(c)}</button>`).join("")}</div>`
          : `<p class="fm-help">Prueba el flujo para ver aquí las columnas de «${esc(cs.from)}» y elegir sin escribir.</p>` : ""}`;
        break;
      }
      case "textarea": ctl = `<div class="fm-in ta"><textarea ${common} rows="${fd.key === "prompt" ? 7 : 4}" ${ph}>${esc(sv)}</textarea>${insBtn}</div>`; break;
      case "number": ctl = `<input type="number" ${common} value="${esc(sv)}" ${ph}>`; break;
      case "bool": return `<div class="fm-f" data-wrap="${esc(fd.key)}"><label class="fm-chk"><input type="checkbox" ${common} ${v ? "checked" : ""}> ${esc(fd.label)}</label>${help}${err}</div>`;
      case "select": {
        const o = fd.options ?? [];
        ctl = `<select ${common}>${v == null && !fd.required ? opt("", "— por defecto —", "") : ""}${o.map(([a, b]) => opt(a, b, sv)).join("")}${sv && !o.some(x => x[0] === sv) ? opt(sv, sv, sv) : ""}</select>`; break;
      }
      case "json": {
        const d = drafts.get(dk(s.id, fd.key));
        const txt = d ?? (v === undefined ? "" : JSON.stringify(v, null, 2));
        ctl = `<textarea ${common} class="mono" rows="${Math.min(10, Math.max(3, txt.split("\n").length))}" ${ph} spellcheck="false">${esc(txt)}</textarea>`;
        return `<div class="fm-f" data-wrap="${esc(fd.key)}">${lab}${ctl}<p class="fm-help">Formato JSON, por ejemplo {"clave": "valor"}. Puedes usar {{…}} dentro de los textos.</p>${help}<p class="fm-err" id="${id}-e" data-err="${esc(fd.key)}" hidden></p></div>`;
      }
      case "step": {
        const steps = flow().steps;
        // en «Si…», «Según el valor» y «Esperar aprobación», vacío = seguir con la siguiente (así lo hace el motor) y hay una opción aparte para terminar
        const jump = s.kind === "logic" && (r.op === "switch" || r.op === "approve" || r.op === "if") && !(r.op === "approve" && fd.key === "else");
        const cur = jump && v === null ? "__end" : sv;
        ctl = `<select ${common}>${opt("", jump ? "Seguir con la tarjeta siguiente" : "Terminar el flujo", cur)}${jump ? opt("__end", "Terminar el flujo", cur) : ""}${steps.map((x, j) => j === i || j === 0 ? "" : opt(x.id, `${j + 1}. ${x.title || x.id}`, cur)).join("")}${sv && !steps.some(x => x.id === sv) ? opt(sv, `(no existe: ${sv})`, sv) : ""}</select>`; break;
      }
      case "flow": {
        const others = doc.flows.filter(x => x.id !== flow().id);
        ctl = `<select ${common}>${opt("", others.length ? "— elige un flujo —" : "— esta plantilla tiene un solo flujo —", sv)}${others.map(x => opt(x.id, x.name || x.id, sv)).join("")}${sv && !others.some(x => x.id === sv) ? opt(sv, sv === flow().id ? "(este mismo flujo: no se puede)" : `(no existe: ${sv})`, sv) : ""}</select>${others.length ? "" : `<p class="fm-help">Crea otro flujo con el botón + de las pestañas de arriba: ese será el que se ejecute desde aquí.</p>`}`;
        break;
      }
      case "ramas": {
        const ramas = ramasDe(s), steps = flow().steps, luego = luegoDe(s);
        const dSel = (rm: { desde: string }, k: number) => `<select data-rama="${k}" data-rf="desde" aria-label="Rama ${k + 1}: tarjeta donde empieza">${opt("", "— elige la tarjeta donde empieza —", rm.desde)}${steps.map((x, j) => j === 0 || j === i || x.id === luego ? "" : opt(x.id, `${j + 1}. ${x.title || x.id}`, rm.desde)).join("")}${rm.desde && !steps.some(x => x.id === rm.desde) ? opt(rm.desde, `(no existe: ${rm.desde})`, rm.desde) : ""}</select>`;
        ctl = `<div class="fm-cases fm-ramas" id="${id}" data-f="${esc(fd.key)}">${ramas.map((rm, k) => `<div class="fm-case fm-rama" role="group" aria-label="Rama ${k + 1}">
<div class="fc-top"><span class="fc-n">${k + 1}</span><input type="text" data-rama="${k}" data-rf="label" value="${esc(rm.label)}" placeholder="Nombre de la rama" aria-label="Rama ${k + 1}: nombre" maxlength="40" spellcheck="false"><button type="button" class="btn icon sm danger" data-act="rama-del" data-k="${k}" aria-label="Quitar la rama ${k + 1} («${esc(rm.label)}») con sus tarjetas" title="${ramas.length < 3 ? "Un «En paralelo» necesita 2 ramas. Para dejar de paralelizar, elimina esta tarjeta" : "Quitar esta rama con sus tarjetas (se puede deshacer)"}" ${ramas.length < 3 ? "disabled" : ""}>${IC.trash}</button></div>
<div class="fc-to"><span>empieza en</span>${dSel(rm, k)}</div>
</div>`).join("")}<button type="button" class="btn sm" data-act="rama-add">${IC.plus}Agregar rama</button>
<details class="fm-adv"><summary>Vista avanzada (JSON)</summary><textarea data-rjson="1" rows="5" spellcheck="false" aria-label="Ramas en JSON">${esc(JSON.stringify(ramas, null, 1))}</textarea><p class="fm-help">Se aplica al salir del cuadro. Si el JSON deja el paralelo inválido, no se cambia nada y se explica por qué.</p></details></div>`;
        break;
      }
      case "cases": {
        const cases = Array.isArray(v) ? v as Rec[] : [], steps = flow().steps;
        const toSel = (c: Rec, k: number) => { const cur = c.to === null ? "__end" : typeof c.to === "string" ? c.to : ""; return `<select data-case="${k}" data-cf="to" aria-label="Caso ${k + 1}: a qué tarjeta va">${opt("", "seguir con la tarjeta siguiente", cur)}${opt("__end", "terminar el flujo", cur)}${steps.map((x, j) => j === i || j === 0 ? "" : opt(x.id, `${j + 1}. ${x.title || x.id}`, cur)).join("")}${cur && cur !== "__end" && !steps.some(x => x.id === cur) ? opt(cur, `(no existe: ${cur})`, cur) : ""}</select>`; };
        ctl = `<div class="fm-cases" id="${id}" data-f="${esc(fd.key)}">${cases.map((c, k) => `<div class="fm-case" role="group" aria-label="Caso ${k + 1}">
<div class="fc-top"><span class="fc-n">${k + 1}</span><input type="text" data-case="${k}" data-cf="label" value="${esc(c.label ?? "")}" placeholder="Nombre de esta salida" aria-label="Caso ${k + 1}: nombre" maxlength="40"><button type="button" class="btn icon sm danger" data-act="case-del" data-k="${k}" aria-label="Quitar el caso ${k + 1}" title="Quitar este caso" ${cases.length < 2 ? "disabled" : ""}>${IC.trash}</button></div>
<div class="fc-cond"><span>Si el valor</span><select data-case="${k}" data-cf="how" aria-label="Caso ${k + 1}: condición">${HOWS.map(([a, b]) => opt(a, b, caseHow(c))).join("")}</select><input type="text" data-case="${k}" data-cf="value" value="${esc(caseVal(c))}" placeholder="con qué se compara" aria-label="Caso ${k + 1}: valor" spellcheck="false"></div>
<div class="fc-to"><span>→ ir a</span>${toSel(c, k)}</div>
</div>`).join("")}<button type="button" class="btn sm" data-act="case-add">${IC.plus}Agregar caso</button></div>`;
        break;
      }
      case "cron": {
        const preset = CRON_PRESETS.some(p => p[0] === sv) && !cronCustom.has(s.id);
        ctl = `<select id="${id}" data-f="${esc(fd.key)}" data-ft="cron-pre" aria-label="${esc(fd.label)}">${CRON_PRESETS.map(([a, b]) => opt(a, b, preset ? sv : "")).join("")}<option value="__custom" ${preset ? "" : "selected"}>Personalizado…</option></select>
${preset ? "" : `<input type="text" class="mono fm-cron" data-f="${esc(fd.key)}" data-ft="cron" value="${esc(sv)}" placeholder="min hora día mes día-semana · ej. 30 8 * * 1-5" aria-label="Horario personalizado (cron)" spellcheck="false"><p class="fm-help">5 partes: minuto, hora, día del mes, mes, día de la semana (0 = domingo). «30 8 * * 1-5» = lunes a viernes 08:30.</p>`}`;
        break;
      }
      case "connection": {
        const cs = host.connections.filter(c => !c.kind || c.kind === "text");     // solo conexiones que responden texto (no imágenes, voz ni ElevenLabs): CLI local y proveedores cloud
        ctl = `<select ${common}>${opt("", "La del bot (la que elijas en cada bot)", sv)}${cs.map(c => opt(c.id, c.name, sv)).join("")}${sv && !cs.some(c => c.id === sv) ? opt(sv, `${sv} (no disponible)`, sv) : ""}</select>`; break;
      }
      case "model": {
        // los modelos de la conexión elegida en «engine» (si el paso no trae conexión, la del bot: no se sabe cuál es aquí → se escribe a mano)
        const conn = host.connections.find(c => c.id === String(getK(r, "engine") ?? "")), ms = conn?.models ?? [];
        const otro = modelCustom.has(s.id) || (!!sv && !ms.some(m => m.id === sv));
        if (!conn || !ms.length || (otro && modelCustom.has(s.id))) {
          ctl = `<input type="text" id="${id}" data-f="${esc(fd.key)}" data-ft="text" value="${esc(sv)}" ${ph} spellcheck="false">${conn && ms.length ? `<button type="button" class="btn sm" data-act="model-list">Elegir de la lista</button>` : ""}`;
          if (!conn) ctl += `<p class="fm-help">Elige una conexión arriba para ver sus modelos.</p>`;
        } else {
          const tag = (m: { origin?: string; probado?: string; cargado?: boolean }) => (m.cargado ? " ● cargado" : "") + (m.probado ? " ✓ probado" : m.origin === "fabrica" ? " · de fábrica" : m.origin === "manual" ? " · escrito por ti" : "");
          ctl = `<select ${common}>${opt("", `El de la conexión${conn.model ? ` (${conn.model})` : ""}`, sv)}${ms.map(m => opt(m.id, `${m.label || m.id}${tag(m)}`, sv)).join("")}${sv && !ms.some(m => m.id === sv) ? opt(sv, `${sv} (escrito)`, sv) : ""}<option value="__otro">Otro… (escribir)</option></select>`;
        }
        break;
      }
      case "account": {
        const svc = fd.service!, def = SERVICES[svc], list = (host.accounts ?? []).filter(a => a.service === svc), known = list.some(a => a.id === sv || a.name.toLowerCase() === sv.toLowerCase());
        ctl = `<select ${common}>${opt("", svc === "linkedin" ? "Canal LinkedIn de las plantillas anteriores" : list.length === 1 ? `La única que tienes (${list[0].name})` : list.length ? "— elige una cuenta —" : `— no tienes cuentas de ${def.label} —`, sv)}${list.map(a => opt(a.id, `${a.name}${a.ready ? "" : " (incompleta)"}`, sv)).join("")}${sv && !known ? opt(sv, `${sv} (no existe)`, sv) : ""}</select>`
          + (list.length ? "" : `<p class="fm-err warn">No hay ninguna cuenta de ${esc(def.label)}. Se crea en «Tools y MCP» → «Cuentas» → «Agregar cuenta» (guarda y cierra este editor para abrirla).</p>`)
          + `<details class="fm-how"><summary>¿Cómo consigo esta cuenta?</summary><p class="fm-help">${esc(def.help)}</p></details>`;
        break;
      }
      case "mcpServer": {
        const ms = host.mcp;
        ctl = `<select ${common}>${opt("", ms.length ? "— elige un servidor —" : "— no hay servidores: agrégalos en Tools y MCP —", sv)}${ms.map(m => opt(m.name, `${m.name}${m.state === "error" ? " (con error)" : ""}`, sv)).join("")}${sv && !ms.some(m => m.name === sv) ? opt(sv, `${sv} (no conectado)`, sv) : ""}</select>`; break;
      }
      case "mcpTool": {
        const srv = host.mcp.find(m => m.name === getK(r, "server"));
        if (srv?.tools?.length) {
          ctl = `<select ${common}>${opt("", "— elige una herramienta —", sv)}${srv.tools.map(t => opt(t.name, t.description ? `${t.name} — ${oneLine(t.description, 60)}` : t.name, sv)).join("")}${sv && !srv.tools.some(t => t.name === sv) ? opt(sv, `${sv} (no la ofrece el servidor)`, sv) : ""}</select>`;
        } else ctl = `<input type="text" ${common} value="${esc(sv)}" placeholder="nombre de la herramienta" spellcheck="false"><p class="fm-help">${srv ? "Este servidor aún no informó sus herramientas: escribe el nombre." : "Elige primero el servidor."}</p>`;
        break;
      }
      case "database": {
        const dbs = host.databases ?? [], list = [{ id: "pradera", name: "Base de Pradera", type: "sqlite", ok: true } as Partial<DbConnectionInfo>, ...dbs.filter(x => x.id !== "pradera")];
        const pr = dbs.find(x => x.id === "pradera"); if (pr) list[0] = pr;
        const cur = sv || "pradera";
        ctl = `<select ${common}>${list.map(x => opt(x.id!, `${x.id === "pradera" ? "Base de Pradera" : x.name} · ${x.type}${x.ok === false ? " (sin conexión)" : ""}`, cur)).join("")}${!list.some(x => x.id === cur) ? opt(cur, `${cur} (no existe)`, cur) : ""}</select>${dbs.length ? "" : `<p class="fm-help">La Base de Pradera está en tu equipo y no necesita configuración. Otras bases se agregan en Tools y MCP.</p>`}`;
        const db = list.find(x => x.id === cur); if (db && db.ok === false) ctl += `<p class="fm-err warn">${esc(db.error ? `Sin conexión: ${db.error}` : "Sin conexión con esta base ahora.")}</p>`;
        break;
      }
      case "table": {
        const dbId = String(getK(r, "connection") || "pradera"), db = (host.databases ?? []).find(x => x.id === dbId), tables = db?.tables ?? [];
        const creates = R(s).op === "insert", known = tables.includes(sv);
        ctl = `<input type="text" ${common} class="mono" value="${esc(sv)}" ${ph} spellcheck="false" autocomplete="off" ${tables.length ? `list="dl-${id}"` : ""}>${tables.length ? `<datalist id="dl-${id}">${tables.map(c => `<option value="${esc(c)}">`).join("")}</datalist><div class="fm-cols" role="group" aria-label="Tablas de la base"><small>Tablas de ${esc(db?.id === "pradera" ? "la Base de Pradera" : db?.name ?? dbId)}:</small>${tables.slice(0, 30).map(c => `<button type="button" class="chip-col ${c === sv ? "on" : ""}" data-act="col" data-k="${esc(fd.key)}" data-v="${esc(c)}" aria-pressed="${c === sv}">${esc(c)}</button>`).join("")}</div>` : ""}
<p class="fm-help">${sv && !known && db ? (creates ? `Tabla nueva: «Guardar filas» la crea con las columnas de las filas.` : `«${esc(sv)}» no está en esta base todavía.`) : creates ? "Elige una tabla o escribe un nombre nuevo: si no existe, se crea." : "Escribe o elige el nombre de la tabla."}</p>`;
        break;
      }
      case "code": {
        const lang = String(getK(r, "lang") || "js"), snips = snippetsFor(lang), info = host.interpreters?.[lang];
        const help = ({ js: "Escribe el cuerpo de una función: recibe input y termina con return. {{…}} NO se interpola aquí: los datos están en input.trigger, input.steps e input.vars.", ts: "Igual que JavaScript; los tipos se ignoran (no se verifican).", python: "Define def main(entrada): con return. Los datos están en entrada[\"trigger\"], entrada[\"steps\"] y entrada[\"vars\"]. {{…}} NO se interpola aquí.", powershell: "$entrada trae los datos del flujo; lo que emite el script al final es el resultado. {{…}} NO se interpola aquí.", bash: "PRADERA_INPUT es la ruta del JSON con los datos; escribe JSON en PRADERA_OUTPUT o imprime el resultado. {{…}} NO se interpola aquí.", cmd: "PRADERA_INPUT es la ruta del JSON con los datos; escribe JSON en PRADERA_OUTPUT o imprime el resultado. {{…}} NO se interpola aquí." } as Rec)[lang] ?? "";
        ctl = `<div class="fm-code"><textarea ${common} class="mono fm-codearea" rows="14" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off" aria-describedby="${id}-h ${id}-e">${esc(sv)}</textarea>
<div class="cd-acts"><button type="button" class="btn sm" data-act="code-tab" title="Abre este código como un archivo de VS Code (con su resaltado y sus extensiones); al guardarlo vuelve aquí">${IC.edit}Editar en pestaña</button>
<select data-ft="code-ex" aria-label="Insertar un ejemplo"><option value="">Ejemplos…</option>${snips.map(x => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("")}</select></div>
${info && !info.found ? `<p class="fm-err warn">${esc(info.hint ?? "No encontré este lenguaje en el equipo.")}</p>` : ""}
<p class="fm-help" id="${id}-h">${esc(help)} Tab sangra; Esc cierra el formulario.</p></div>`;
        break;
      }
      case "approval": {
        const ok = approvedOf(s), calc = s.kind === "code" && isNodeLang(r.lang || "js");
        const warn = s.kind === "program" ? "Ejecuta un programa de tu equipo con TODOS tus permisos (archivos, red, otros programas). Nada lo aísla. Cada argumento va aparte, sin shell."
          : calc ? "Corre en un proceso aparte con los permisos de Node: no puede leer ni escribir fuera de su carpeta de trabajo ni lanzar programas. NO corta la red y NO es un aislamiento de seguridad: ejecuta solo código que entiendas."
          : "Corre con TODOS los permisos de tu usuario: archivos, red y programas. Nada lo aísla. Ejecuta solo código que entiendas.";
        return `<div class="fm-f cd-approval" data-wrap="approval"><label class="fm-l">${esc(fd.label)}</label>
<div class="cd-badges"><span class="cd-acc ${calc ? "calc" : "full"}">${s.kind === "program" ? "Acceso total" : calc ? "Cálculo (JS)" : "Acceso total"}</span><span class="cd-state ${ok ? "ok" : "pend"}" data-cd="state" role="status">${stateText(ok)}</span>
<button type="button" class="btn sm ${ok ? "" : "pri"}" data-act="code-approve" ${on.codeApprove ? "" : "disabled"}>${ok ? "Revisar de nuevo" : "Revisar y aprobar…"}</button></div>
<p class="fm-help">${esc(warn)} Hasta que la apruebes no corre sola (horario, carpeta, webhook, Telegram); a mano te pregunta. Cambiar cualquier cosa (código, variables, carpeta, tiempo) pide aprobar de nuevo. Guardar la plantilla no aprueba.</p></div>`;
      }
      case "sql": ctl = `<div class="fm-in ta"><textarea ${common} class="mono fm-sql" rows="8" ${ph} spellcheck="false" autocomplete="off" autocapitalize="off">${esc(sv)}</textarea>${insBtn}</div><p class="fm-help">Los datos van en «Valores para los ?», no pegados al SQL: escribe <code>?</code> donde va cada dato. El botón { } lo hace por ti.</p>`; break;
      case "voiceConnection": ctl = selectorConexionVoz(host.connections, sv, common); break;
      case "audioFile": {
        const opciones = opcionesArchivoAudio(flow().steps, i);
        ctl = `<input type="text" ${common} list="${id}-audios" value="${esc(sv)}" placeholder="${esc(fd.placeholder ?? "")}" spellcheck="false"><datalist id="${id}-audios">${opciones.map(o=>`<option value="${esc(o.referencia)}">${esc(o.nombre)}</option>`).join("")}</datalist>`;
        break;
      }
      case "voiceNames": {
        const connId = String(getK(r, fd.connKey ?? "connection") ?? "");
        const conn = connId ? host.connections.find(c=>c.id===connId) : undefined;
        ctl = selectorVocesMultiples(conn, sv, common);
        break;
      }
      case "voiceName": {
        const conn = host.connections.find(c => c.id === String(getK(r, fd.connKey ?? "connection") ?? "")) ?? (s.kind === "eleven" && !fd.connKey && !String(getK(r, "connection") ?? "") ? host.connections.find(c => c.kind === "elevenlabs") : undefined);
        ctl = selectorNombreVoz(conn, sv, common, fd.placeholder ?? "", vozCustom.has(s.id));
        break;
      }
      case "elevenConnection": {
        const ecs = host.connections.filter(c => c.kind === "elevenlabs");
        ctl = `<select ${common}>${opt("", ecs.length ? (fd.key === "voicesConnection" ? "Elige la cuenta de las voces" : "La primera conexión ElevenLabs") : "— no hay conexiones ElevenLabs —", sv)}${ecs.map(c => opt(c.id, c.name, sv)).join("")}${sv && !ecs.some(c => c.id === sv) ? opt(sv, `${sv} (no disponible)`, sv) : ""}</select>${ecs.length ? "" : `<p class="fm-help">Crea una conexión «ElevenLabs» en Tools y MCP → Conexiones de IA y pon tu llave en «Clave». La llave queda cifrada en el IDE.</p>`}`;
        break;
      }
      case "imageConnection": {
        const ics = host.connections.filter(c => c.kind === "image");
        ctl = `<select ${common}>${opt("", ics.length ? "La primera disponible" : "— no hay conexiones de imágenes —", sv)}${ics.map(c => opt(c.id, c.name, sv)).join("")}${sv && !ics.some(c => c.id === sv) ? opt(sv, `${sv} (no disponible)`, sv) : ""}</select>${ics.length ? "" : `<p class="fm-help">Crea una conexión de imágenes en Tools y MCP (por ejemplo, una API compatible con OpenAI de tipo «imágenes»).</p>`}`;
        break;
      }
      case "localImageConnection": {
        const lcs = host.connections.filter(c => c.kind === "imagelocal");
        ctl = `<select ${common}>${opt("", "Los ajustes pradera.localImage.* (como antes)", sv)}${lcs.map(c => opt(c.id, c.name, sv)).join("")}${sv && !lcs.some(c => c.id === sv) ? opt(sv, `${sv} (no disponible)`, sv) : ""}</select><p class="fm-help">${lcs.length ? "Elige la conexión «Local · Imagen» que trae el programa y los modelos." : "Crea una conexión «Local · Imagen» en Tools y MCP → Conexiones de IA, o deja esto vacío y usa los ajustes."}</p>`;
        break;
      }
      case "saveAs": ctl = `<input type="text" ${common} class="mono" data-old="${esc(sv)}" value="${esc(sv)}" ${ph} spellcheck="false" autocomplete="off">`;
        return `<div class="fm-f" data-wrap="${esc(fd.key)}">${lab}${ctl}<p class="fm-help">${sv && /^\w+$/.test(sv) ? `Las tarjetas siguientes lo usan como <code>{{steps.${esc(sv)}}}</code>` : esc(fd.help ?? "")}${cardOf(s)?.output ? ` · entrega: ${esc(cardOf(s)!.output)}` : ""}</p><p class="fm-err" id="${id}-e" data-err="${esc(fd.key)}" hidden></p></div>`;
    }
    return `<div class="fm-f" data-wrap="${esc(fd.key)}">${lab}${ctl}${help}${err}</div>`;
  }
  /** En campos que piden un NOMBRE DE COLUMNA, las columnas reales de las filas de entrada ya probadas. */
  function colSuggest(s: Step, fd: Field, i: number): { cols: string[]; from: string; stale: boolean } | null {
    if (!["field", "by", "key"].includes(fd.key)) return null;
    const rows = R(s).rows; if (typeof rows !== "string") return null;
    const m = /\{\{\s*steps\.(\w+)((?:\.[^\s.{}]+)*)\s*\}\}/.exec(rows); if (!m) return null;
    const f = flow(), j = f.steps.findIndex((x, k) => k < i && refOf(x) === m[1]); if (j < 0) return null;
    const src = f.steps[j], rs = resOf(f, src.id);
    let d = rs?.rec && !rs.rec.skipped ? dataOf(rs.rec) : undefined;
    for (const k of m[2].split(".").filter(Boolean)) d = d && typeof d === "object" ? (d as Rec)[k] : undefined;
    return { cols: columnsOf(d), from: src.title || src.id, stale: !!rs?.stale };
  }
  function renderForm() {
    const i = stepIdx(sel), show = formOpen && view === "flow" && i >= 0;
    formEl.hidden = !show;
    if (!show) { formEl.innerHTML = ""; return; }
    const fk = focusKey(), sc = formEl.scrollTop;
    const s = flow().steps[i], r = R(s), card = cardOf(s), trig = i === 0;
    const variants = isLoopOp(s) ? [] : CARDS.filter(c => c.kind === s.kind && !(c.kind === "logic" && (c.op === "each" || c.op === "endEach")));
    const isIf = s.kind === "logic" && (r.op === "if" || r.op === "switch" || r.op === "approve" || r.op === "return");
    const errMode = r.onError === "continue" || r.onError === "goto" ? String(r.onError) : "";
    const nextSel = s.next === null ? "__end" : typeof s.next === "string" ? s.next : "";
    formEl.innerHTML = `
<div class="fm-head ${gcls(card)}"><span class="ic">${iconOf(card)}</span><div><small>Tarjeta ${i + 1}${trig ? " · disparador" : ""}</small><b>${esc(card?.label ?? s.kind)}</b></div><button class="btn icon sm" data-act="form-close" aria-label="Cerrar el formulario (Escape)">${IC.x}</button></div>
${on.test ? `<div class="fm-tabs" role="tablist" aria-label="Vista de la tarjeta"><button role="tab" data-act="ftab" data-t="cfg" aria-selected="${formTab === "cfg"}" class="${formTab === "cfg" ? "on" : ""}">Configurar</button><button role="tab" data-act="ftab" data-t="data" aria-selected="${formTab === "data"}" class="${formTab === "data" ? "on" : ""}">Datos${(() => { const rs = resOf(flow(), s.id); return rs?.rec ? `<i class="dt-dot r-${rs.rec.skipped ? "skip" : rs.rec.status === "error" ? "err" : "ok"} ${rs.stale ? "stale" : ""}" aria-hidden="true"></i>` : ""; })()}</button></div>` : ""}
${on.test && formTab === "data" ? `<div class="fm-body fm-data" role="tabpanel">${dataHtml(s, i)}</div>` : `<div class="fm-body" role="tabpanel">
<p class="fm-hint">${esc(card?.hint ?? "")}</p>
${variants.length > 1 ? `<div class="fm-f"><label class="fm-l" for="fm-variant">Tipo</label><select id="fm-variant" data-ft="variant">${variants.map(c => `<option value="${CARDS.indexOf(c)}" ${c === card ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select><p class="fm-help">Cambia la acción manteniendo lo que ya configuraste cuando calza.</p></div>` : ""}
<div class="fm-f" data-wrap="title"><label class="fm-l" for="fm-title">Título<span class="req" aria-hidden="true">*</span></label><input id="fm-title" type="text" data-f="title" data-ft="title" value="${esc(s.title)}" aria-required="true" maxlength="80"><p class="fm-err" data-err="title" hidden></p></div>
${camposAgrupados((card?.fields ?? []).filter(fd => visible(fd, r)), fd => fieldHtml(s, fd, i), fieldSections.get(s.id))}
${card?.output && !card.fields.some(f => f.type === "saveAs") ? `<p class="fm-out">Deja disponible: <code>${esc(card.output)}</code></p>` : ""}
${LO.salidasDivisibles(s).map(x => `<button type="button" class="btn sm" data-act="dividir-salida" data-id="${esc(s.id)}" data-salida="${esc(x.key)}">Dividir en paralelo${x.label ? ` · ${esc(x.label)}` : ""}</button>`).join(" ")}
${trig ? "" : `<details class="fm-adv" ${formEl.dataset.adv === "1" ? "open" : ""}><summary>Avanzado</summary>
  <div class="fm-f"><label class="fm-l" for="fm-anim">Animación del bot</label><select id="fm-anim" data-f="anim" data-ft="select">${`<option value="">Ninguna</option>`}${ANIMS.map(([a, b]) => `<option value="${a}" ${s.anim === a ? "selected" : ""}>${b}</option>`).join("")}</select></div>
  <div class="fm-f"><label class="fm-l" for="fm-retries">Reintentos si falla</label><input id="fm-retries" type="number" min="0" max="10" data-f="retries" data-ft="number" value="${s.retries ?? ""}" placeholder="0"></div>
  <div class="fm-f"><label class="fm-chk"><input type="checkbox" data-f="writes" data-ft="bool" ${s.writes ? "checked" : ""}> Pide confirmación al ejecutar</label><p class="fm-help">Para tarjetas que escriben, envían o borran algo.</p></div>
  ${isIf ? "" : `<div class="fm-f" data-wrap="__next"><label class="fm-l" for="fm-next">Después de esta tarjeta</label><select id="fm-next" data-f="__next" data-ft="next"><option value="" ${nextSel === "" ? "selected" : ""}>Seguir con la siguiente</option><option value="__end" ${nextSel === "__end" ? "selected" : ""}>Terminar el flujo aquí</option>${flow().steps.map((x, j) => j === 0 || j === i ? "" : `<option value="${esc(x.id)}" ${nextSel === x.id ? "selected" : ""}>Ir a ${j + 1}. ${esc(x.title || x.id)}</option>`).join("")}${typeof s.next === "string" && stepIdx(s.next) < 0 ? `<option value="${esc(s.next)}" selected>(no existe: ${esc(s.next)})</option>` : ""}</select><p class="fm-err" data-err="__next" hidden></p></div>`}
  ${isLoopOp(s) ? "" : `<div class="fm-f" data-wrap="onError"><label class="fm-l" for="fm-onerr">Si esta tarjeta falla</label><select id="fm-onerr" data-f="onError" data-ft="onerr"><option value="" ${errMode === "" ? "selected" : ""}>Detener el flujo</option><option value="continue" ${errMode === "continue" ? "selected" : ""}>Anotar el error y seguir con la siguiente</option><option value="goto" ${errMode === "goto" ? "selected" : ""}>Anotar el error e ir a otra tarjeta…</option></select>
  ${errMode === "goto" ? `<select data-f="onErrorTo" data-ft="select" aria-label="A qué tarjeta ir si falla" style="margin-top:6px"><option value="">— elige la tarjeta —</option>${flow().steps.map((x, j) => j === 0 || j === i ? "" : `<option value="${esc(x.id)}" ${r.onErrorTo === x.id ? "selected" : ""}>${j + 1}. ${esc(x.title || x.id)}</option>`).join("")}</select>` : ""}
  <p class="fm-help">${errMode ? "El error queda en el historial y en {{steps.error.mensaje}}." : "Si además la plantilla tiene un flujo de error (pestaña Entradas), se ejecuta al detenerse."}</p><p class="fm-err" data-err="onErrorTo" hidden></p></div>`}
</details>`}
</div>`}
${trig ? `<p class="fm-foot-note">El disparador siempre va primero. Para cambiarlo usa «Tipo» o arrastra otro disparador encima.</p>` : `<div class="fm-acts">
  <button class="btn sm" data-act="n-left" data-id="${esc(s.id)}" ${i <= 1 ? "disabled" : ""} aria-label="Mover a la izquierda">${IC.left}</button>
  <button class="btn sm" data-act="n-right" data-id="${esc(s.id)}" ${i >= flow().steps.length - 1 ? "disabled" : ""} aria-label="Mover a la derecha">${IC.right}</button>
  ${on.test ? `<button class="btn sm" data-act="test-upto" data-id="${esc(s.id)}" ${testing ? "disabled" : ""} title="Corre el flujo hasta esta tarjeta y muestra lo que devuelve">${IC.play}Probar hasta aquí</button>` : ""}
  <button class="btn sm" data-act="n-dup" data-id="${esc(s.id)}" aria-label="Duplicar" title="Duplicar">${IC.copy}</button>
  <button class="btn sm danger" data-act="n-del" data-id="${esc(s.id)}">${IC.trash}Eliminar</button>
</div>`}`;
    updateFormErrors();
    formEl.scrollTop = sc;
    restoreFocus(fk);
  }
  function updateFormErrors() {
    if (formEl.hidden || !sel) return;
    const pr = stepProblems(sel);
    formEl.querySelectorAll<HTMLElement>("[data-err]").forEach(el => {
      const k = el.dataset.err!, mine = pr.filter(p => p.key === k);
      el.hidden = !mine.length;
      if (mine.some(p => p.sev === "grave")) {
        const section = el.closest<HTMLDetailsElement>("details.fm-section");
        if (section) section.open = true;
      }
      el.innerHTML = mine.map(p => esc(p.msg.replace(/^«[^»]*»:\s*/, "")) + (p.fix ? ` <button class="lnk" data-act="fix-step" data-k="${esc(k)}">${esc(p.fix.label)}</button>` : "")).join("<br>");
      el.classList.toggle("warn", mine.length > 0 && mine.every(p => p.sev === "aviso"));
      const ctl = formEl.querySelector<HTMLElement>(`[data-f="${cssq(k)}"]`);
      ctl?.classList.toggle("bad", mine.some(p => p.sev === "grave"));
      if (ctl) ctl.setAttribute("aria-invalid", String(mine.some(p => p.sev === "grave")));
    });
  }

  // ---------------------------------------------------------------- entradas
  function usesOf(name: string) { let n = 0; for (const f of doc.flows) for (const s of f.steps) if (matchAll(VAR_RE, strings(s)).includes(name)) n++; return n; }
  function renderVars() {
    const fk = focusKey();
    const missing = [...new Set(problems.filter(p => p.fix).map(p => /entrada (\w+)/.exec(p.msg)?.[1]).filter(Boolean) as string[])];
    varsEl.innerHTML = `<div class="vr">
<h2>Entradas de la plantilla</h2>
<p class="help">Cada bot que use esta plantilla llena estas entradas a su manera: la URL a vigilar, la carpeta, el número de WhatsApp… En las tarjetas se usan como <code>{{vars.NOMBRE}}</code> con el botón <b>{ }</b>. Son las mismas para todos los flujos.</p>
${missing.length ? `<div class="vr-miss">${IC.warn}<span>Las tarjetas usan entradas que no existen:</span>${missing.map(m => `<button class="btn sm pri" data-act="var-create" data-name="${esc(m)}">${IC.plus}Crear ${esc(m)}</button>`).join("")}</div>` : ""}
${doc.vars.length ? `<div class="vr-list" role="list">
<div class="vr-row vr-hd" aria-hidden="true"><span>Nombre</span><span>Qué es (lo ve quien configura el bot)</span><span>Valor por defecto</span><span>Secreta</span><span></span></div>
${doc.vars.map(v => {
      const u = usesOf(v.name);
      return `<div class="vr-row" role="listitem" data-uid="${v.uid}">
<div><input class="mono" data-v="name" data-uid="${v.uid}" data-old="${esc(v.name)}" value="${esc(v.name)}" placeholder="NOMBRE" aria-label="Nombre de la entrada" spellcheck="false" autocomplete="off"><small class="vr-use">${u ? `usada en ${u} ${u === 1 ? "tarjeta" : "tarjetas"}` : "sin usar todavía"}</small><p class="fm-err" data-verr="${v.uid}" hidden></p></div>
<input data-v="description" data-uid="${v.uid}" value="${esc(v.description)}" placeholder="Ej.: Página que se revisa" aria-label="Descripción de ${esc(v.name)}">
<input data-v="def" data-uid="${v.uid}" value="${esc(v.secret ? "" : v.def)}" ${v.secret ? `disabled placeholder="Las secretas no llevan valor por defecto"` : `placeholder="Sin valor por defecto"`} aria-label="Valor por defecto de ${esc(v.name)}">
<label class="fm-chk vr-sec"><input type="checkbox" data-v="secret" data-uid="${v.uid}" ${v.secret ? "checked" : ""}><span>Secreta</span></label>
<button class="btn icon sm danger" data-act="var-del" data-uid="${v.uid}" aria-label="Eliminar la entrada ${esc(v.name)}" title="Eliminar entrada">${IC.trash}</button>
</div>`;
    }).join("")}</div>` : `<p class="empty sm">Esta plantilla no tiene entradas. Agrégalas para lo que cambia de un bot a otro (direcciones, carpetas, números).</p>`}
<button class="btn" data-act="var-add">${IC.plus}Agregar entrada</button>
<p class="help">Las secretas (contraseñas, tokens) se piden en un cuadro seguro del IDE y nunca se guardan en la plantilla.</p>
<h2 class="vr-h2">Si un flujo falla</h2>
${doc.flows.length > 1 ? `<div class="vr-onerr"><label for="vr-onerr">Ejecutar este flujo de la plantilla</label><select id="vr-onerr" data-h="onerr"><option value="">Ninguno: solo se avisa del error</option>${doc.flows.map(x => `<option value="${esc(x.id)}" ${doc.onError === x.id ? "selected" : ""}>${esc(x.name || x.id)}</option>`).join("")}</select></div>
<p class="help">Cuando cualquier otro flujo se detiene por un error, se ejecuta el que elijas aquí (cada flujo puede tener el suyo propio: se elige en la barra «Si este flujo falla», arriba de sus tarjetas, y manda sobre éste). Ahí puedes usar <code>{{trigger.error}}</code> (qué pasó), <code>{{trigger.step}}</code> (en qué tarjeta) y <code>{{trigger.flow}}</code> (en qué flujo). Ponle el disparador «Cuando falla otro flujo».</p>`
  : `<p class="help">Para avisarte o reaccionar cuando algo falla, crea otro flujo en esta plantilla (botón + de las pestañas) con el disparador «Cuando falla otro flujo» y vuelve aquí a elegirlo.</p>`}
</div>`;
    updateVarsErrors();
    restoreFocus(fk);
  }
  function updateVarsErrors() {
    varsEl.querySelectorAll<HTMLElement>("[data-verr]").forEach(el => {
      const mine = problems.filter(p => p.varUid === el.dataset.verr);
      el.hidden = !mine.length; el.textContent = mine.map(p => p.msg).join(" · ");
      varsEl.querySelector(`[data-v=name][data-uid="${cssq(el.dataset.verr!)}"]`)?.classList.toggle("bad", mine.length > 0);
    });
  }

  // ---------------------------------------------------------------- lista de problemas
  function renderProblems() {
    plistEl.hidden = !probsOpen;
    if (!probsOpen) return;
    const fk = focusKey();
    const where = (p: Problem) => p.head ? "Plantilla" : p.varUid ? "Entradas" : p.flow !== undefined
      ? `${doc.flows.length > 1 ? `${doc.flows[p.flow]?.name} · ` : ""}${p.step ? `tarjeta ${doc.flows[p.flow]?.steps.findIndex(s => s.id === p.step) + 1}` : "flujo"}` : "";
    plistEl.innerHTML = `<div class="pb-head"><b>${problems.length ? `${graves().length} por resolver · ${problems.length - graves().length} avisos` : "Todo en orden"}</b><span class="help">${graves().length ? "Lo rojo impide guardar." : "Los avisos no impiden guardar."}</span><button class="btn icon sm" data-act="probs" aria-label="Ocultar problemas">${IC.x}</button></div>
<ul>${problems.map((p, k) => `<li class="${p.sev}"><button class="pb-go" data-act="prob" data-p="${k}"><span class="pb-ic">${IC.warn}</span><small>${esc(where(p))}</small><span>${esc(p.msg)}</span></button>${p.fix ? `<button class="btn sm" data-act="prob-fix" data-p="${k}">${esc(p.fix.label)}</button>` : ""}</li>`).join("") || `<li class="none">${IC.ok} No hay problemas. Puedes guardar.</li>`}</ul>`;
    restoreFocus(fk);
  }
  function goProblem(p: Problem) {
    if (p.head) { nameIn.focus(); nameIn.select(); return; }
    if (p.varUid) { view = "vars"; render(); varsEl.querySelector<HTMLInputElement>(`[data-v=name][data-uid="${cssq(p.varUid)}"]`)?.focus(); return; }
    if (p.flow === undefined) return;
    fi = p.flow; view = "flow";
    if (p.step) { sel = p.step; formOpen = true; if (p.key === "__next" || p.key === "anim" || p.key === "retries") formEl.dataset.adv = "1"; }
    render(); scrollToSel();
    const ctl = p.key ? formEl.querySelector<HTMLElement>(`[data-f="${cssq(p.key)}"]`) : null;
    if (ctl) { ctl.focus(); ctl.scrollIntoView({ block: "center", behavior: "smooth" }); } else focusNode(sel);
  }

  // ---------------------------------------------------------------- menús emergentes
  function openPop(p: Pop) {
    closePop(false); pop = p;
    const el = document.createElement("div");
    el.className = "ed-pop"; el.setAttribute("role", "dialog");
    if (p.type === "ins") {
      const i = stepIdx(sel), s = flow().steps[i];
      const lpairs = loopInfo(flow().steps).pairs, around = loopsAround(lpairs, i);
      // fuera de un ciclo ya cerrado, su fila y lo de su cuerpo no son listas completas: se ofrece el «Fin del ciclo»
      const hidden = new Set<number>(); for (const lp of lpairs) if (!around.includes(lp)) for (let k = lp.s; k < lp.e; k++) hidden.add(k);
      for (const lp of around) hidden.add(lp.s);
      const prev = flow().steps.slice(1, i).filter((_, k) => !hidden.has(k + 1));
      const tr = tests.get(flow().id), sg = sigsOf(flow());
      const isSql = cardOf(s)?.fields.find(f => f.key === p.key)?.type === "sql";
      if (isSql && !p.sql) p.sql = "param";
      const fl = cardOf(s)?.fields.find(f => f.key === p.key)?.label ?? p.key;
      el.setAttribute("aria-label", `Insertar un dato en ${fl}`);
      const item = (tok: string, label: string, extra = "", ex?: string) => `<button class="pp-it" data-act="tok" data-tok="${esc(tok)}"><code>${esc(tok)}</code><span>${esc(label)}${esc(extra)}${ex !== undefined ? ` <em>${esc(ex)}</em>` : ""}</span></button>`;
      const stepItems = (x: Step) => {
        const j = flow().steps.indexOf(x), ref = refOf(x), c = cardOf(x), rec = tr?.recs.get(x.id)?.slice(-1)[0];
        let h = `<h6>${j + 1}. ${esc(x.title || x.id)}${rec && sg.get(x.id) !== tr!.sigs.get(x.id) ? ` <small>prueba desactualizada</small>` : ""}</h6>` + item(`{{steps.${ref}}}`, "resultado completo", c?.output ? ` — ${c.output}` : "", rec ? dataSummary(rec) : undefined);
        const d = rec && !rec.skipped && rec.status === "ok" ? dataOf(rec) : undefined;
        if (Array.isArray(d)) { h += item(`{{steps.${ref}.length}}`, "cantidad de filas", "", fmtN(d.length)); for (const [pth, v] of leaves(d[0], ["0"], 1)) h += item(`{{steps.${ref}.${pth.join(".")}}}`, pathLabel(pth), "", fmtVal(v, 40)); }
        else if (d && typeof d === "object") for (const [pth, v] of leaves(d)) h += item(`{{steps.${ref}.${pth.join(".")}}}`, pathLabel(pth), "", fmtVal(v, 40));
        return h;
      };
      const loopSec = around.slice().reverse().map(lp => {
        const each = flow().steps[lp.s], rn = rowName(each);
        // ejemplo de fila: la de la primera vuelta probada, o el primer elemento de la lista que recorre
        let ex: unknown;
        const er = tr?.recs.get(each.id)?.[0], ed = er ? dataOf(er) : undefined;
        if (ed && typeof ed === "object" && !Array.isArray(ed) && "fila" in (ed as Rec)) ex = (ed as Rec).fila;
        if (ex === undefined) { const m = /\{\{\s*steps\.(\w+)((?:\.[^\s.{}]+)*)\s*\}\}/.exec(String(R(each).rows ?? "")); const src = m && flow().steps.find((x, k) => k < lp.s && refOf(x) === m[1]); const sr = src ? tr?.recs.get(src.id)?.slice(-1)[0] : undefined; let d = sr ? dataOf(sr) : undefined; for (const k of (m?.[2] ?? "").split(".").filter(Boolean)) d = d && typeof d === "object" ? (d as Rec)[k] : undefined; if (Array.isArray(d)) ex = d[0]; }
        let h = `<h6 class="pp-loop">${IC.loop}Dentro de «${esc(each.title)}»</h6>` + item(`{{steps.${rn}}}`, "la fila actual", "", ex !== undefined ? fmtVal(ex, 40) : undefined);
        if (ex && typeof ex === "object") for (const [pth, v] of leaves(ex)) h += item(`{{steps.${rn}.${pth.join(".")}}}`, `fila actual › ${pathLabel(pth)}`, "", fmtVal(v, 40));
        else if (ex === undefined && on.test) h += `<p class="pp-empty">${tr ? "La última prueba no dejó un ejemplo de fila (¿la lista venía vacía o no se alcanzó?)." : "Prueba el flujo para ver las columnas reales de cada fila."}</p>`;
        return h + item("{{steps.ciclo.numero}}", "número de la vuelta (1, 2, 3…)") + item("{{steps.ciclo.total}}", "cuántas filas recorre el ciclo");
      }).join("");
      const sqlBar = isSql ? `<div class="pp-sql" role="group" aria-label="Cómo insertar en el SQL"><button class="btn sm ${p.sql === "param" ? "on" : ""}" data-act="sqlmode" data-m="param" aria-pressed="${p.sql === "param"}">Como ? (recomendado)</button><button class="btn sm ${p.sql === "literal" ? "on" : ""}" data-act="sqlmode" data-m="literal" aria-pressed="${p.sql === "literal"}">Pegado en el SQL</button><small>${p.sql === "param" ? "Escribe ? en el SQL y agrega el dato a «Valores para los ?», en su orden." : "Ojo: pegar datos dentro del SQL puede romper la consulta si traen comillas."}</small></div>` : "";
      const noTest = on.test && i > 1 && !tr ? `<p class="pp-empty pp-try">Prueba el flujo para ver los campos reales de cada tarjeta (nombre, precio, cantidad…). <button class="btn sm" data-act="test-upto" data-id="${esc(flow().steps[i - 1].id)}">${IC.play}Probar hasta la tarjeta ${i}</button></p>` : "";
      el.innerHTML = `<div class="pp-head"><b>Insertar en «${esc(fl)}»</b><small>Se escribe donde está el cursor</small></div>
<div class="pp-sec"><h5>Entradas de la plantilla</h5>${doc.vars.filter(v => v.name).map(v => item(`{{vars.${v.name}}}`, v.description || v.name, v.secret ? " · secreta" : "")).join("") || `<p class="pp-empty">Aún no hay entradas. <button class="lnk" data-act="view-vars">Crear en Entradas</button></p>`}</div>
${sqlBar}${loopSec ? `<div class="pp-sec">${loopSec}</div>` : ""}<div class="pp-sec"><h5>Lo que devolvieron las tarjetas anteriores</h5>${noTest}${prev.map(stepItems).join("") || `<p class="pp-empty">Esta es la primera tarjeta después del disparador: todavía no hay resultados que usar.</p>`}</div>
<div class="pp-sec"><h5>Del disparador y fechas</h5>${triggerTokens(String(R(flow().steps[0]).trigger ?? "")).map(([t, l]) => item(t, l)).join("")}</div>`;
    } else {
      el.setAttribute("aria-label", "Elegir la tarjeta a agregar");
      const ac = p.accion, aid = ac && "id" in ac ? ac.id : "", ref = flow().steps.find(x => x.id === aid), rt = ref ? `«${ref.title || ref.id}»` : "";
      const head = !ac ? `Agregar en la posición ${p.at + 1}` : "dividir" in ac ? (ac.primera ? "Elige la acción del segundo camino" : "Elige la acción del primer camino") : "rama" in ac ? "Agregar una rama al «En paralelo»"
        : ac.dir === "fwd" ? `Agregar después de ${rt}` : ac.dir === "back" ? `Agregar antes de ${rt}` : paraleloQueContieneId(aid) ? `Agregar una rama ${ac.dir === "up" ? "arriba" : "abajo"} de la de ${rt}` : `Poner ${rt} en paralelo con la nueva (${ac.dir === "up" ? "arriba" : "abajo"})`;
      el.innerHTML = `<div class="pp-head"><b>${esc(head)}</b></div><div class="pl-search">${IC.search}<input type="search" data-search="pick" placeholder="Buscar tarjeta…" aria-label="Buscar tarjeta"></div><div class="pp-list">${cardList("", false, "pick-card")}</div>`;
    }
    root.appendChild(el);
    placePop(el, p.anchor);
    (el.querySelector("input,button") as HTMLElement | null)?.focus();
  }
  function placePop(el: HTMLElement, anchor: HTMLElement) {
    const a = anchor.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(380, vw - 24); el.style.width = w + "px";
    el.style.maxHeight = "460px";
    const h = Math.min(el.scrollHeight, 460, vh - 24);
    let left = Math.min(Math.max(12, a.left + a.width / 2 - w / 2), vw - w - 12);
    let top = a.bottom + 8; if (top + h > vh - 12) top = Math.max(12, a.top - h - 8);
    if (pop?.type === "ins") {          // al lado del formulario, sin tapar el campo
      const fr = formEl.getBoundingClientRect();
      left = fr.left - w - 10 >= 12 ? fr.left - w - 10 : Math.min(Math.max(12, a.right - w), vw - w - 12);
      top = fr.left - w - 10 >= 12 ? Math.min(Math.max(12, a.top - 60), Math.max(12, vh - h - 12)) : top;
    }
    el.style.left = left + "px"; el.style.top = top + "px"; el.style.maxHeight = Math.min(460, vh - top - 12) + "px";
  }
  function closePop(refocus = true) {
    const p = pop; pop = null;
    root.querySelector(".ed-pop")?.remove();
    if (refocus && p) {
      if (p.type === "ins") formEl.querySelector<HTMLElement>(`[data-f="${cssq(p.key)}"]`)?.focus();
      else if (document.contains(p.anchor)) p.anchor.focus();
    }
  }
  function insertToken(tok: string) {
    if (pop?.type !== "ins") return;
    const key = pop.key, mode = pop.sql;
    const el = formEl.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-f="${cssq(key)}"]`);
    closePop(false);
    if (!el) return;
    const keep = document.activeElement === el;
    let a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    if (!keep && lastCaret?.key === key && lastCaret.stepId === sel && lastCaret.b <= el.value.length) { a = lastCaret.a; b = lastCaret.b; }
    if (mode === "param") {                        // SQL: un ? en el texto y el dato en «Valores para los ?», en su orden
      const s = flow().steps[stepIdx(sel)]; if (!s) return;
      const r = R(s), before = el.value.slice(0, a).replace(/'[^']*'|"[^"]*"/g, "");
      const n = (before.match(/\?/g) ?? []).length;
      let params: unknown[] = [];
      const pv = r.params; if (Array.isArray(pv)) params = [...pv]; else if (typeof pv === "string" && pv.trim()) { try { const j = JSON.parse(pv); if (Array.isArray(j)) params = j; } catch { /* se reemplaza */ } }
      params.splice(Math.min(n, params.length), 0, tok);
      const sqlTxt = el.value.slice(0, a) + "?" + el.value.slice(b);
      mutate(() => { setK(r, key, sqlTxt); r.params = params; drafts.delete(dk(s.id, "params")); });
      lastCaret = { key, a: a + 1, b: a + 1, stepId: s.id, flowId: flow().id };
      status(`Agregué ? en el SQL y ${tok} como valor ${n + 1} de «Valores para los ?»`, true);
      formEl.querySelector<HTMLTextAreaElement>(`[data-f="${cssq(key)}"]`)?.focus();
      return;
    }
    el.focus(); el.setRangeText(tok, a, b, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    status(mode === "literal" ? `Insertado ${tok} dentro del SQL. Ojo: si el dato trae comillas puede romper la consulta; lo seguro es usar ?` : `Insertado ${tok}`, mode === "literal");
  }

  // ---------------------------------------------------------------- foco
  function focusKey(): string | null {
    const a = document.activeElement as HTMLElement | null;
    if (!a || !root.contains(a)) return null;
    const d = a.dataset;
    if (d.f) return `[data-f="${cssq(d.f)}"]${d.ft === "cron" ? "[data-ft=cron]" : ""}`;
    if (d.v) return `[data-v="${d.v}"][data-uid="${cssq(d.uid ?? "")}"]`;
    if (d.ft === "variant") return "[data-ft=variant]";
    if (d.act) return `[data-act="${d.act}"]${d.id ? `[data-id="${cssq(d.id)}"]` : ""}${d.i ? `[data-i="${d.i}"]` : ""}${d.at ? `[data-at="${d.at}"]` : ""}${d.p ? `[data-p="${d.p}"]` : ""}`;
    return null;
  }
  function restoreFocus(k: string | null) {
    if (!k) return;
    const a = document.activeElement as HTMLElement | null;
    if (a && a !== document.body && root.contains(a) && a.isConnected) return;
    (root.querySelector(k) as HTMLElement | null)?.focus({ preventScroll: true });
  }
  function focusNode(id: string | null) { if (!id) return; requestAnimationFrame(() => stageEl.querySelector<HTMLElement>(`.nd-hit[data-id="${cssq(id)}"]`)?.focus({ preventScroll: true })); }
  function scrollToSel() {
    const i = stepIdx(sel); if (i < 0) return;
    requestAnimationFrame(() => {
      const p = P[i]; if (!p) return;
      const z = VW.z, vw = scrollEl.clientWidth, vh = scrollEl.clientHeight, sl = scrollEl.scrollLeft, st = scrollEl.scrollTop;
      const formW = edEl.classList.contains("frm-on") && window.innerWidth < 1180 ? formEl.offsetWidth : 0;
      const x = p.x * z, y = p.y * z, w = W * z, h = NH * z;
      let nl = sl, nt = st;
      if (x < sl + 20) nl = Math.max(0, x - 60); else if (x + w > sl + vw - formW - 20) nl = x + w - vw + formW + 60;
      if (freeNow) { if (y < st + 20) nt = Math.max(0, y - 60); else if (y + h > st + vh - 20) nt = y + h - vh + 60; }
      if (nl !== sl || nt !== st) scrollEl.scrollTo({ left: nl, top: nt, behavior: smooth() });
    });
  }
  const smooth = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

  // ================================================================ eventos
  function selectNode(id: string, open = true) { sel = id; if (open) formOpen = true; render(); scrollToSel(); }
  listen(root, "click", e => {
    const t = e.target as HTMLElement;
    if (pop && !t.closest(".ed-pop") && !t.closest("[data-act=ins],[data-act=plus]")) closePop(false);
    const el = t.closest<HTMLElement>("[data-act]"); if (!el || !root.contains(el)) return;
    if (justDragged && el.closest(".pl-card,.nd-hit")) { e.preventDefault(); return; }
    const d = el.dataset, act = d.act!;
    switch (act) {
      case "views": configureViews($<HTMLDialogElement>(".rv-editor"), doc.views ?? [], doc.flows, views => mutate(() => { doc.views = views.length ? views : undefined; })); break;
      case "save": save(); break;
      case "loop-cancel": { const id = loopAsk?.from; loopAsk = null; renderBanner(); focusNode(id ?? null); break; }
      case "loop-unwrap": case "loop-all": {
        const f = flow(), lp = loopAsk ? pairOf(f, loopAsk.eachId) : undefined; loopAsk = null;
        if (!lp) { renderBanner(); break; }
        const ids = act === "loop-all" ? f.steps.slice(lp.s, lp.e + 1).map(x => x.id) : [f.steps[lp.s].id, f.steps[lp.e].id];
        removeIds(fi, ids, act === "loop-all" ? `Ciclo borrado con ${ids.length - 2} ${ids.length - 2 === 1 ? "tarjeta" : "tarjetas"} de adentro` : "Ciclo quitado: sus tarjetas siguen en el flujo, una sola vez");
        sel = f.steps[Math.min(lp.s, f.steps.length - 1)]?.id ?? null; render(); focusNode(sel); break;
      }
      case "test": runTest(); break;
      case "test-upto": runTest(d.id); break;
      case "ftab": formTab = d.t === "data" ? "data" : "cfg"; renderForm(); formEl.querySelector<HTMLElement>(`[data-act=ftab][data-t="${formTab}"]`)?.focus(); break;
      case "dt-ins": useToken(d.tok!, +d.i!); break;
      case "dt-copy": { const rec = resOf(flow(), d.id!, undefined, true)?.rec; if (rec?.output != null) copyText(rec.output, "Copié la salida completa de la tarjeta"); break; }
      case "col": { const s = flow().steps[stepIdx(sel)]; if (s) { mutate(() => setK(R(s), d.k!, d.v)); status(`Columna «${d.v}» elegida`); } break; }
      case "close": requestClose(false); break;
      case "close-save": save(true); break;
      case "close-discard": close(); break;
      case "close-cancel": closeAsk = null; renderBanner(); break;
      case "banner-x": banner = null; renderBanner(); break;
      case "undo": undo(); break;
      case "redo": redo(); break;
      case "probs": probsOpen = !probsOpen; renderHead(); renderProblems(); if (probsOpen) plistEl.querySelector<HTMLElement>("[data-act=prob]")?.focus(); break;
      case "pal-toggle": palOpen = !palOpen; try { on.view?.set(palKey, palOpen); } catch { /* preferencia opcional */ } render(); if (palOpen) palEl.querySelector<HTMLInputElement>("[data-search=pal]")?.focus(); break;
      case "tab": if (renaming !== null) break; fi = +d.i!; view = "flow"; delAsk = null; if (stepIdx(sel) < 0) { sel = null; formOpen = false; } render(); break;
      case "tab-ren": renaming = +d.i!; renderTabs(); break;
      case "tab-del": delAsk = +d.i!; renderTabs(); tabsEl.querySelector<HTMLElement>("[data-act=tab-del-no]")?.focus(); break;
      case "tab-del-no": delAsk = null; renderTabs(); break;
      case "tab-del-yes": {
        const k = delAsk!; delAsk = null; if (doc.flows.length < 2) break;
        const nm = doc.flows[k].name, gone = doc.flows[k].id;
        mutate(() => { doc.flows.splice(k, 1); for (const x of doc.flows) if (x.onError?.flow === gone) delete x.onError; fi = Math.max(0, Math.min(fi >= k ? fi - 1 : fi, doc.flows.length - 1)); sel = null; formOpen = false; });
        status(`Flujo «${nm}» eliminado`, true); break;
      }
      case "tab-add": {
        mutate(() => {
          let n = doc.flows.length + 1; const ids = new Set(doc.flows.map(f => f.id)); while (ids.has(`flujo-${n}`)) n++;
          doc.flows.push({ id: `flujo-${n}`, name: `Flujo ${doc.flows.length + 1}`, steps: [newStep(MANUAL, "t")] });
          fi = doc.flows.length - 1; view = "flow"; sel = null; formOpen = false; renaming = fi;
        });
        status("Flujo nuevo: comparte las entradas con los demás. Escribe su nombre y pulsa Enter.");
        break;
      }
      case "view-vars": closePop(false); view = "vars"; formOpen = false; render(); break;
      case "node": {
        if (e.shiftKey || e.ctrlKey || e.metaKey) { toggleMsel(d.id!); break; }       // Mayús/Ctrl + clic: selección múltiple
        const had = msel.size > 0; msel.clear();
        if (d.id === sel && formOpen) { if (had) renderCanvas(); scrollToSel(); break; }
        selectNode(d.id!); break;
      }
      case "z-in": setZoomAt(LZ.pasoZoom(VW.z, 1)); break;
      case "z-out": setZoomAt(LZ.pasoZoom(VW.z, -1)); break;
      case "z-100": setZoomAt(1); break;
      case "z-fit": fitToView(); break;
      case "lz-tidy": tidy(); break;
      case "lz-flat": clearPos(); break;
      case "n-left": case "n-right": { const i = stepIdx(d.id); moveStep(i, act === "n-left" ? i - 1 : i + 2); break; }
      case "n-dup": duplicateStep(d.id!); break;
      case "n-del": deleteStep(d.id!); break;
      case "form-close": formOpen = false; render(); focusNode(sel); break;
      case "plus": openPop({ type: "pick", at: +d.at!, anchor: el }); break;
      case "dividir-salida": openPop({ type: "pick", at: stepIdx(d.id) + 1, anchor: el, accion: { dividir: d.id!, salida: d.salida! } }); break;
      case "add-dir": openPop({ type: "pick", at: stepIdx(d.id) + 1, anchor: el, accion: { id: d.id!, dir: d.d as LO.Dir } }); break;
      case "rama-add": openPop({ type: "pick", at: stepIdx(sel) + 1, anchor: el, accion: { rama: sel ?? "" } }); break;
      case "rama-del": { const s = flow().steps[stepIdx(sel)]; if (s) cambiarRamas(s.id, LO.quitarRama(flow().steps, s.id, +d.k!), "rama-del"); break; }
      case "pick-card": { const p = pop; closePop(false); if (p?.type === "pick") { if (p.accion) agregarConManija(p.accion, CARDS[+d.c!], p.anchor); else insertCard(CARDS[+d.c!], p.at); } break; }
      case "pal-card": { const c = CARDS[+d.c!]; const i = stepIdx(sel); insertCard(c, c.kind === "trigger" ? 0 : i >= 0 ? i + 1 : flow().steps.length); if (window.innerWidth <= 940) { palOpen = false; render(); } break; }
      case "model-list": modelCustom.delete(sel!); renderForm(); break;
      case "voice-list": vozCustom.delete(sel!); renderForm(); break;
      case "voices": if (d.conn) { on.voces?.(d.conn); status("Pidiendo las voces de tu cuenta ElevenLabs…", true); } break;
      case "open-conns": on.abrirConexiones?.(); break;
      case "ins": if (pop?.type === "ins" && pop.key === d.k) closePop(); else openPop({ type: "ins", key: d.k!, anchor: el }); break;
      case "tok": insertToken(d.tok!); break;
      case "sqlmode": if (pop?.type === "ins") { const pp = pop; pp.sql = d.m === "literal" ? "literal" : "param"; openPop(pp); } break;
      case "prob": { const p = problems[+d.p!]; if (p) goProblem(p); break; }
      case "prob-fix": { const p = problems[+d.p!]; p?.fix?.run(); break; }
      case "fix-step": { const p = stepProblems(sel ?? "").find(x => x.key === d.k && x.fix); p?.fix?.run(); break; }
      case "var-create": createVar(d.name!); break;
      case "code-tab": {
        const s = flow().steps[stepIdx(sel)]; if (!s || s.kind !== "code") break;
        on.codeEdit?.({ template: base?.id ?? slug(doc.name), flow: flow().id, stepId: s.id, lang: String(R(s).lang || "js"), code: String(R(s).code ?? "") });
        status("Abrí el código en una pestaña de VS Code: al guardarla (Ctrl+S) vuelve aquí.");
        break;
      }
      case "code-approve": {
        const s = flow().steps[stepIdx(sel)]; if (!s || !isCodeStep(s)) break;
        on.codeApprove?.(cleanStep(s));
        status("Revisa el código en el cuadro del IDE y apruébalo ahí.");
        break;
      }
      case "case-add": { const s = flow().steps[stepIdx(sel)]; if (!s) break; mutate(() => { const r = R(s); const cs = Array.isArray(r.cases) ? r.cases as Rec[] : (r.cases = []) as Rec[]; cs.push({ label: `Caso ${cs.length + 1}`, contains: "" }); }); formEl.querySelector<HTMLInputElement>(".fm-case:last-of-type [data-cf=label]")?.focus(); break; }
      case "case-del": { const s = flow().steps[stepIdx(sel)]; if (!s) break; mutate(() => { const cs = R(s).cases; if (Array.isArray(cs) && cs.length > 1) cs.splice(+d.k!, 1); }); break; }
      case "var-add": mutate(() => { doc.vars.push({ uid: uid(), name: "", description: "", def: "", secret: false }); }); varsEl.querySelector<HTMLInputElement>(".vr-row:last-child [data-v=name]")?.focus(); break;
      case "var-del": { const v = doc.vars.find(x => x.uid === d.uid); if (!v) break; const u = usesOf(v.name); mutate(() => { doc.vars = doc.vars.filter(x => x.uid !== d.uid); }); status(`Entrada ${v.name || "sin nombre"} eliminada${u ? ` · ojo: la usan ${u} tarjetas` : ""}`, true); break; }
    }
  });
  listen(root, "dblclick", e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-act=tab]"); if (!el) return;
    renaming = +el.dataset.i!; renderTabs();
  });
  listen(root, "mousedown", e => { if ((e.target as HTMLElement).closest(".fm-ins")) e.preventDefault(); });   // no robar la selección del campo

  listen(root, "input", e => {
    const t = e.target as HTMLInputElement;
    const d = t.dataset;
    if (d.h === "name") { mutate(() => { doc.name = t.value; }, "h-name", "light"); return; }
    if (d.h === "desc") { mutate(() => { doc.description = t.value; }, "h-desc", "light"); return; }
    if (d.search === "pal") { palQuery = t.value; renderPalette(); return; }
    if (d.search === "pick") { const l = root.querySelector(".ed-pop .pp-list"); if (l) l.innerHTML = cardList(t.value, false, "pick-card"); return; }
    if (t.dataset.ren !== undefined) { const k = +t.dataset.ren; snap("ren" + k); doc.flows[k].name = t.value; renderHead(); return; }
    if (d.v) {
      const v = doc.vars.find(x => x.uid === d.uid); if (!v) return;
      if (d.v === "secret") return;
      mutate(() => {
        if (d.v === "name") { const up = t.value.toUpperCase().replace(/[\s-]+/g, "_"); if (up !== t.value) { const p = t.selectionStart; t.value = up; t.setSelectionRange(p, p); } v.name = up; }
        else if (d.v === "description") v.description = t.value; else if (d.v === "def") v.def = t.value;
      }, `v-${d.v}-${d.uid}`, "light");
      return;
    }
    if (d.case !== undefined && sel) {
      if (t.tagName === "SELECT") return;          // los desplegables del caso se aplican en «change»
      const s = flow().steps[stepIdx(sel)], c = s && (R(s).cases as Rec[] | undefined)?.[+d.case]; if (!c) return;
      mutate(() => { if (d.cf === "label") c.label = t.value; else if (d.cf === "value") setCase(c, caseHow(c), t.value); }, `case-${sel}-${d.case}-${d.cf}`, "light");
      return;
    }
    if (d.f && sel) {
      const s = flow().steps[stepIdx(sel)]; if (!s) return;
      queueMicrotask(() => noteCaret(t));
      const r = R(s), ft = d.ft;
      if (ft === "audioFile" || ft === "voiceNames" && t.tagName === "INPUT" || ft === "text" || ft === "textarea" || ft === "code" || ft === "saveAs" || ft === "table" || ft === "sql" || ft === "mcpTool" && t.tagName === "INPUT" || ft === "cron") {
        mutate(() => {
          const req = cardOf(s)?.fields.find(f => f.key === d.f)?.required;
          setK(r, d.f!, t.value === "" && !req && ft !== "cron" ? undefined : t.value);
        }, `f-${sel}-${d.f}`, "light");
      } else if (ft === "title") mutate(() => { s.title = t.value; }, `f-${sel}-title`, "light");
      else if (ft === "number") mutate(() => { setK(r, d.f!, t.value === "" ? undefined : Number(t.value)); }, `f-${sel}-${d.f}`, "light");
      else if (ft === "json") {
        const key = dk(s.id, d.f!), txt = t.value;
        snap(`f-${sel}-${d.f}`);
        if (!txt.trim()) { drafts.delete(key); setK(r, d.f!, undefined); }
        else { try { setK(r, d.f!, JSON.parse(txt)); drafts.delete(key); } catch { drafts.set(key, txt); } }
        light();
      }
    }
  });
  /** Recordar dónde estaba el cursor (campo y tarjeta) para insertar datos con { } o desde «Datos». */
  const noteCaret = (t: HTMLInputElement) => {
    if (sel && t.dataset?.f && (t.dataset.ft === "text" || t.dataset.ft === "textarea" || t.dataset.ft === "title" || t.dataset.ft === "sql") && t.selectionStart != null)
      lastCaret = { key: t.dataset.f, a: t.selectionStart, b: t.selectionEnd ?? t.selectionStart, stepId: sel, flowId: flow().id };
  };
  for (const ev of ["focusout", "focusin", "keyup", "mouseup"] as const) listen(root, ev, e => noteCaret(e.target as HTMLInputElement));
  listen(root, "change", e => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const d = t.dataset;
    if (d.v === "secret") { const v = doc.vars.find(x => x.uid === d.uid); if (v) mutate(() => { v.secret = (t as HTMLInputElement).checked; if (v.secret) v.def = ""; }); return; }
    if (d.v === "name") {        // renombrar una entrada actualiza sus usos
      const old = d.old ?? "", nw = t.value;
      if (old && nw && old !== nw && /^[A-Z][A-Z0-9_]*$/.test(nw) && !doc.vars.some(v => v.name === nw && v.uid !== d.uid)) {
        let n = 0; mutate(() => { n = renameRefs("vars", old, nw, doc.flows); });
        if (n) status(`Entrada renombrada: actualicé ${n} ${n === 1 ? "uso" : "usos"} de {{vars.${old}}}`, true);
      }
      d.old = nw; render(); return;
    }
    if (d.ft === "code-ex" && sel) {
      const s = flow().steps[stepIdx(sel)], sn = s && snippetsFor(String(R(s).lang || "js")).find(x => x.id === t.value); if (!s || !sn) return;
      mutate(() => { const cur = String(R(s).code ?? "").replace(/\s+$/, ""); R(s).code = cur ? cur + "\n\n" + sn.code : sn.code; });
      status(`Ejemplo «${sn.label}» agregado al código`, true); return;
    }
    if (d.ft === "turn") { turnSel.set(d.id!, +t.value); renderForm(); formEl.querySelector<HTMLElement>("[data-ft=turn]")?.focus(); return; }
    if (d.ft === "lzdir") { lzDir = t.value === "h" ? "h" : "v"; saveViewSoon(); return; }
    if (d.ft === "runbot") { runBot = t.value; runPick = ""; runbarForce = true; renderCanvas(); return; }
    if (d.ft === "runpick") { runPick = t.value; runbarForce = true; renderCanvas(); return; }
    if (d.ft === "testbot") { testBot = t.value; testBoxHtml = ""; renderHead(); return; }
    if (d.ft === "variant" && sel) { const s = flow().steps[stepIdx(sel)]; if (s) changeVariant(s, CARDS[+t.value]); return; }
    if (d.h === "flowerr") {
      mutate(() => { const f = flow(); if (t.value && t.value !== f.id) f.onError = { flow: t.value }; else delete f.onError; });
      errBarEl.querySelector<HTMLElement>("select")?.focus();
      status(t.value ? "Flujo de error elegido para este flujo" : "Este flujo usa el flujo de error de la plantilla", true); return;
    }
    if (d.h === "onerr") { mutate(() => { doc.onError = t.value; }); status(t.value ? "Flujo de error elegido" : "Sin flujo de error", true); return; }
    if (d.lane !== undefined || d.rf !== undefined || d.rjson !== undefined) {            // nombre de un carril del lienzo · controles de ramas del formulario · JSON avanzado
      const pid = d.lane ?? sel ?? "", steps = flow().steps, k = +(d.k ?? d.rama ?? 0);
      const res = d.rjson !== undefined ? LO.ramasDeJson(steps, pid, t.value) : d.rf === "desde" ? LO.cambiarDesde(steps, pid, k, t.value) : LO.renombrarRama(steps, pid, k, t.value);
      cambiarRamas(pid, res, "rama-" + pid + "-" + k);
      if (res.ok && d.lane !== undefined) requestAnimationFrame(() => stageEl.querySelector<HTMLElement>(`.ln-in[data-lane="${cssq(pid)}"][data-k="${k}"]`)?.focus({ preventScroll: true }));
      return;
    }
    if (d.case !== undefined && sel && t.tagName === "SELECT") {
      const s = flow().steps[stepIdx(sel)], c = s && (R(s).cases as Rec[] | undefined)?.[+d.case]; if (!c) return;
      mutate(() => { if (d.cf === "how") setCase(c, t.value, caseVal(c)); else if (d.cf === "to") { if (t.value === "") delete c.to; else c.to = t.value === "__end" ? null : t.value; } });
      return;
    }
    if (!d.f || !sel) return;
    const s = flow().steps[stepIdx(sel)]; if (!s) return;
    const r = R(s), ft = d.ft;
    if (ft === "saveAs") {         // renombrar un resultado actualiza las tarjetas que lo usan
      const old = d.old ?? "", nw = t.value;
      if (old && nw && old !== nw && /^\w+$/.test(nw)) {
        const later = flow().steps.slice(stepIdx(sel) + 1);
        let n = 0; mutate(() => { const tmp: Flow[] = [{ id: "", name: "", steps: later }]; n = renameRefs("steps", old, nw, tmp); flow().steps.splice(stepIdx(sel) + 1, later.length, ...tmp[0].steps); });
        if (n) status(`Resultado renombrado: actualicé ${n} ${n === 1 ? "uso" : "usos"} de {{steps.${old}}}`, true);
      }
      d.old = nw; render(); return;
    }
    if (ft === "bool") mutate(() => { const c = (t as HTMLInputElement).checked; if (d.f === "writes") { if (c) s.writes = true; else delete s.writes; } else setK(r, d.f!, c); });
    else if (ft === "onerr") mutate(() => { const v = t.value; if (!v) { delete r.onError; delete r.onErrorTo; } else { r.onError = v; if (v !== "goto") delete r.onErrorTo; } });
    else if (ft === "select" || ft === "step" || ft === "flow" || ft === "connection" || ft === "database" || ft === "imageConnection" || ft === "localImageConnection" || ft === "voiceConnection" || ft === "elevenConnection" || ft === "mcpServer" || ft === "mcpTool" && t.tagName === "SELECT") {
      mutate(() => {
        const v = t.value;
        if (d.f === "anim") { if (v) s.anim = v as Step["anim"]; else delete s.anim; return; }
        setK(r, d.f!, v === "" ? undefined : ft === "step" && v === "__end" ? null : v);
        if (s.kind === "code" && d.f === "lang") { const cur = String(r.code ?? "").trim(); if (!cur || Object.values(STARTER).some(x => x.trim() === cur)) r.code = STARTER[v] ?? ""; }      // cambiar de lenguaje cambia el código de partida, nunca el que ya escribiste
        if (ft === "mcpServer") { const srv = host.mcp.find(m => m.name === v); if (srv?.tools?.length && !srv.tools.some(x => x.name === r.tool)) r.tool = ""; }
      });
    } else if (ft === "next") mutate(() => { const v = t.value; if (v === "") delete s.next; else if (v === "__end") s.next = null; else s.next = v; });
    else if (ft === "voiceNames" && t instanceof HTMLSelectElement) {
      mutate(() => setK(r, d.f!, Array.from(t.selectedOptions).map(o=>o.value).join(",")));
    }
    else if (ft === "voiceName") {
      if (t.value === "__otro") { vozCustom.add(s.id); renderForm(); formEl.querySelector<HTMLInputElement>(`input[data-f="${cssq(d.f!)}"]`)?.focus(); }
      else mutate(() => { setK(r, d.f!, t.value === "" ? undefined : t.value); });
    }
    else if (ft === "model") {
      if (t.value === "__otro") { modelCustom.add(s.id); renderForm(); formEl.querySelector<HTMLInputElement>(`input[data-f="${cssq(d.f!)}"]`)?.focus(); }
      else { modelCustom.delete(s.id); mutate(() => { setK(r, d.f!, t.value === "" ? undefined : t.value); }); }
    }
    else if (ft === "cron-pre") {
      if (t.value === "__custom") { cronCustom.add(s.id); renderForm(); formEl.querySelector<HTMLInputElement>("[data-ft=cron]")?.focus(); }
      else { cronCustom.delete(s.id); mutate(() => { setK(r, d.f!, t.value); }); }
    }
  });
  listen(root, "toggle", e => { const t = e.target as HTMLElement;
    if (t.classList?.contains("fm-section") && sel) {
      const states = fieldSections.get(sel) ?? {};
      states[t.dataset.section!] = (t as HTMLDetailsElement).open;
      fieldSections.set(sel,states);
    }
    if (t.classList?.contains("fm-adv")) formEl.dataset.adv = (t as HTMLDetailsElement).open ? "1" : ""; }, { capture: true });

  // ---- teclado
  const isField = (el: EventTarget | null) => el instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  function onKey(e: KeyboardEvent) {
    if ($<HTMLDialogElement>(".rv-editor").open) return;
    if (closed) return;
    const t = e.target as HTMLElement;
    if (t instanceof HTMLTextAreaElement && t.dataset.ft === "code" && e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {        // en el campo de código, Tab sangra (Esc sale)
      e.preventDefault(); e.stopPropagation();
      const a = t.selectionStart, b = t.selectionEnd, v = t.value;
      const from = v.lastIndexOf("\n", a - 1) + 1, multi = v.slice(a, b).includes("\n");
      let next: string, na = a, nb = b;
      if (e.shiftKey || multi) {
        const block = v.slice(from, b), lines = block.split("\n");
        const out = e.shiftKey ? lines.map(l => l.replace(/^( {1,2}|\t)/, "")) : lines.map(l => "  " + l);
        next = v.slice(0, from) + out.join("\n") + v.slice(b);
        na = Math.max(from, a + (out[0].length - lines[0].length)); nb = b + (out.join("\n").length - block.length);
      } else { next = v.slice(0, a) + "  " + v.slice(b); na = nb = a + 2; }
      t.value = next; t.setSelectionRange(na, nb);
      t.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (t instanceof HTMLInputElement && t.dataset.ren !== undefined) {
      if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); const k = +t.dataset.ren; if (!doc.flows[k].name.trim()) doc.flows[k].name = `Flujo ${k + 1}`; renaming = null; t.blur(); render(); tabsEl.querySelector<HTMLElement>(`[data-act=tab][data-i="${k}"]`)?.focus(); }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation();
      if (cancelDrag) return cancelDrag();
      if (pop) return closePop();
      if (loopAsk) { loopAsk = null; renderBanner(); return; }
      if (closeAsk) { closeAsk = null; renderBanner(); return; }
      if (delAsk !== null) { delAsk = null; renderTabs(); return; }
      if (msel.size) { const keep = sel; msel.clear(); renderCanvas(); focusNode(keep); return; }
      if (formOpen && view === "flow" && sel) { formOpen = false; render(); focusNode(sel); return; }
      if (probsOpen) { probsOpen = false; renderHead(); renderProblems(); return; }
      if (palOpen && window.innerWidth <= 940) { palOpen = false; render(); return; }
      return requestClose(true);
    }
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
    if (mod && !isField(t) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (mod && !isField(t) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
    if (pop && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const items = Array.from(root.querySelectorAll<HTMLElement>(".ed-pop button")); const k = items.indexOf(document.activeElement as HTMLElement);
      if (items.length) { e.preventDefault(); items[(k + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); }
      return;
    }
    if (isField(t)) return;
    const hit = t.closest?.(".nd-hit") as HTMLElement | null;
    if (view === "flow" && e.code === "Space" && (t === scrollEl || t === document.body)) { e.preventDefault(); spaceDown = true; scrollEl.classList.add("pan-ready"); return; }
    if (view === "flow" && !mod && !e.altKey && !pop && (t === scrollEl || t === document.body || hit)) {
      if (e.key === "+" || e.key === "=") { e.preventDefault(); setZoomAt(LZ.pasoZoom(VW.z, 1)); return; }
      if (e.key === "-" || e.key === "_") { e.preventDefault(); setZoomAt(LZ.pasoZoom(VW.z, -1)); return; }
      if (e.key === "0") { e.preventDefault(); setZoomAt(1); return; }
    }
    if (hit && view === "flow" && !e.altKey && (mod || freeNow) && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {   // flechas: mover la tarjeta en el lienzo (Mayús = paso grande)
      e.preventDefault();
      const stp = e.shiftKey ? 100 : LZ.GRID, id = hit.dataset.id!, ids = msel.has(id) && msel.size > 1 ? [...msel] : [id];
      nudge(ids, e.key === "ArrowLeft" ? -stp : e.key === "ArrowRight" ? stp : 0, e.key === "ArrowUp" ? -stp : e.key === "ArrowDown" ? stp : 0, `mv-${id}`);
      focusNode(id); return;
    }
    if ((e.key === "Delete" || e.key === "Supr") && view === "flow" && sel && (hit || t === document.body || !root.contains(t) || t === scrollEl)) {
      const target = hit?.dataset.id ?? sel; if (stepIdx(target) > 0) { e.preventDefault(); deleteStep(target!); }
      return;
    }
    if (hit && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      const i = stepIdx(hit.dataset.id), j = i + (e.key === "ArrowLeft" ? -1 : 1);
      if (e.altKey) { if (i > 0 && j > 0 && j < flow().steps.length) moveStep(i, e.key === "ArrowLeft" ? i - 1 : i + 2); return; }
      const nx = flow().steps[j]; if (!nx) return;
      sel = nx.id; render(); focusNode(nx.id); scrollToSel();
    }
  }
  document.addEventListener("keydown", onKey, { capture: true, signal: life.signal });

  // ---- arrastrar (puntero propio: funciona con mouse, lápiz y touch, y sin el DnD nativo)
  function dropIndex(x: number, y: number, drag: Drag): number | null {
    const sr = scrollEl.getBoundingClientRect();
    if (canvasEl.hidden || x < sr.left || x > sr.right || y < sr.top || y > sr.bottom) return null;
    if ("card" in drag && drag.card.kind === "trigger") return 0;
    const st = stageEl.getBoundingClientRect(), z = VW.z, sx = (x - st.left) / z, n = flow().steps.length;
    if (freeNow) { lastDrop = { x: sx - W / 2, y: (y - st.top) / z - NH / 2 }; const i = stepIdx(sel); return Math.max(1, i >= 0 ? i + 1 : n); }   // en el lienzo libre la tarjeta cae donde se suelta
    let k = 0; for (let i = 0; i < n; i++) if (nodeX(i) + W / 2 < sx) k = i + 1;
    return Math.max(1, Math.min(k, n));
  }
  let lastDrop: LZ.Pos = { x: 0, y: 0 };
  function showDrop(k: number | null, drag: Drag) {
    const el = stageEl.querySelector<HTMLElement>(".ed-drop"); if (!el) return;
    if (k === null) { el.hidden = true; return; }
    const node = stageEl.querySelector<HTMLElement>(".ed-node"); const top = node ? parseFloat(node.style.top) : 40;
    el.hidden = false;
    if (k === 0) { el.className = "ed-drop rep"; el.style.left = nodeX(0) - 6 + "px"; el.style.top = top - 6 + "px"; el.style.width = W + 12 + "px"; el.style.height = NH + 12 + "px"; el.textContent = "Soltar para cambiar el disparador"; return; }
    if (freeNow && "card" in drag) { const q = LZ.snapPos(LZ.clampPos(lastDrop)); el.className = "ed-drop free"; el.textContent = ""; el.style.left = q.x + "px"; el.style.top = q.y + "px"; el.style.width = W + "px"; el.style.height = NH + "px"; return; }
    const noop = "from" in drag && (k === drag.from || k === drag.from + 1);
    el.className = "ed-drop" + (noop ? " noop" : ""); el.textContent = "";
    const fs = flow().steps, lp = loopInfo(fs).pairs;
    const into = loopsAround(lp, k).pop();
    if (lp.length || ("card" in drag && drag.card.op === "each")) { const t = document.createElement("span"); t.className = "dp-lab" + (into ? " in" : ""); t.textContent = into ? `dentro de «${fs[into.s].title}»` : "fuera de los ciclos"; el.appendChild(t); }
    el.style.left = nodeX(k) - G / 2 - 3 + "px"; el.style.top = top - 10 + "px"; el.style.width = "6px"; el.style.height = NH + 20 + "px";
  }
  function beginDrag(e: PointerEvent, drag: Drag, src: HTMLElement) {
    const sx = e.clientX, sy = e.clientY; let started = false, ghost: HTMLElement | null = null, target: number | null = null, raf = 0, lx = sx;
    const label = "card" in drag ? drag.card.label : flow().steps[drag.from]?.title ?? "";
    const tick = () => {
      const r = scrollEl.getBoundingClientRect();
      if (lx < r.left + 60 && lx > r.left - 20) scrollEl.scrollLeft -= 14; else if (lx > r.right - 60 && lx < r.right + 20) scrollEl.scrollLeft += 14;
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => {
      lx = ev.clientX;
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        started = true; closePop(false);
        ghost = document.createElement("div"); ghost.className = `ed-ghost ${"card" in drag ? gcls(drag.card) : gcls(cardOf(flow().steps[drag.from]))}`;
        ghost.innerHTML = `<span class="ic">${iconOf("card" in drag ? drag.card : cardOf(flow().steps[drag.from]))}</span>${esc(label)}`;
        root.appendChild(ghost); edEl.classList.add("dragging"); src.classList.add("drag-src");
        if ("card" in drag && window.innerWidth <= 940) { palOpen = false; edEl.classList.add("pal-off"); }
        raf = requestAnimationFrame(tick);
      }
      ghost!.style.transform = `translate(${ev.clientX + 14}px, ${ev.clientY + 10}px)`;
      target = dropIndex(ev.clientX, ev.clientY, drag); showDrop(target, drag);
    };
    const end = (commit: boolean) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      cancelAnimationFrame(raf); ghost?.remove(); edEl.classList.remove("dragging"); src.classList.remove("drag-src"); showDrop(null, drag);
      cancelDrag = null;
      if (!started) return;
      justDragged = true; setTimeout(() => { justDragged = false; }, 0);
      if (!commit || target === null) { if ("card" in drag && window.innerWidth <= 940) render(); return; }
      if ("card" in drag) insertCard(drag.card, target, freeNow && drag.card.kind !== "trigger" ? LZ.snapPos(LZ.clampPos(lastDrop)) : undefined); else if (target !== drag.from && target !== drag.from + 1) moveStep(drag.from, target);
    };
    const up = () => end(true), cancel = () => end(false);
    cancelDrag = () => end(false);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
  }
  /** Desplazar el lienzo arrastrando el fondo (o con Espacio / botón del medio sobre cualquier punto). Un clic en el fondo sin arrastrar quita la selección múltiple. */
  function beginPan(e: PointerEvent) {
    const sx = e.clientX, sy = e.clientY, l0 = scrollEl.scrollLeft, t0 = scrollEl.scrollTop; let moved = false;
    const move = (ev: PointerEvent) => { if (pinching) return; if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return; moved = true; scrollEl.classList.add("panning"); scrollEl.scrollLeft = l0 - (ev.clientX - sx); scrollEl.scrollTop = t0 - (ev.clientY - sy); };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); scrollEl.classList.remove("panning");
      if (!moved && msel.size) { msel.clear(); renderCanvas(); }
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  /** Marco de selección (Mayús + arrastrar en el fondo): selecciona las tarjetas que toca. */
  function beginMarquee(e: PointerEvent) {
    const mq = stageEl.querySelector<HTMLElement>(".ed-marquee"); if (!mq) return;
    const st = stageEl.getBoundingClientRect(), z = VW.z, x0 = (e.clientX - st.left) / z, y0 = (e.clientY - st.top) / z; let started = false;
    const box = (ev: PointerEvent) => { const x1 = (ev.clientX - st.left) / z, y1 = (ev.clientY - st.top) / z; return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; };
    const hits = (b: { x: number; y: number; w: number; h: number }) => flow().steps.filter((_, i) => P[i] && P[i].x < b.x + b.w && b.x < P[i].x + W && P[i].y < b.y + b.h && b.y < P[i].y + NH).map(x => x.id);
    const move = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      started = true; const b = box(ev); mq.hidden = false; mq.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
      const inside = new Set(hits(b)); stageEl.querySelectorAll<HTMLElement>(".ed-node").forEach(n => n.classList.toggle("msel", inside.has(n.dataset.id ?? "")));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      mq.hidden = true;
      if (!started) return;
      const ids = hits(box(ev)); msel.clear(); ids.forEach(x => msel.add(x)); renderCanvas();
      status(ids.length ? `${ids.length} ${ids.length === 1 ? "tarjeta seleccionada" : "tarjetas seleccionadas"}: arrastra una y se mueven todas` : "No había tarjetas dentro del marco");
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  /**
   * Arrastrar el cuerpo de una tarjeta la MUEVE en el lienzo (solo cambia `pos`: el orden de ejecución no se toca). Si hay varias seleccionadas, van juntas.
   * Rejilla de 20 px; con Alt, libre. Esc cancela y deja todo como estaba.
   */
  function beginMove(e: PointerEvent, id: string) {
    if (view !== "flow") return;
    const f = flow(); if (stepIdx(id) < 0) return;
    const ids = msel.has(id) && msel.size > 1 ? [...msel].filter(x => f.steps.some(s => s.id === x)) : [id];
    const sx = e.clientX, sy = e.clientY, start = new Map<string, LZ.Pos>(); let started = false, pid = e.pointerId;
    const move = (ev: PointerEvent) => {
      if (pinching) return;
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        started = true; closePop(false);
        snap("mv" + Date.now());                                       // un solo paso de «deshacer» para todo el gesto
        const wasFree = LZ.hasFree(f.steps);
        if (!wasFree) { materialize(f); renderCanvas(); }               // la primera vez, todas fijan su sitio actual y el flujo pasa al lienzo libre
        ids.forEach(x => { const i = stepIdx(x); start.set(x, { ...(LZ.validPos(f.steps[i].pos) ? f.steps[i].pos! : P[i]) }); });
        try { scrollEl.setPointerCapture(pid); } catch { /* sin captura */ }
        edEl.classList.add("moving");
      }
      const lead = start.get(id)!, z = VW.z;
      const np = LZ.clampPos(LZ.snapPos({ x: lead.x + (ev.clientX - sx) / z, y: lead.y + (ev.clientY - sy) / z }, ev.altKey));
      const ddx = np.x - lead.x, ddy = np.y - lead.y;
      for (const x of ids) {
        const st = start.get(x)!, s = f.steps[stepIdx(x)]; if (!s) continue;
        s.pos = LZ.clampPos({ x: st.x + ddx, y: st.y + ddy });
        const el = stageEl.querySelector<HTMLElement>(`.ed-node[data-id="${cssq(x)}"]`); if (el) { el.style.left = s.pos.x + "px"; el.style.top = s.pos.y + "px"; }
      }
      redrawFree();
      const r = scrollEl.getBoundingClientRect();                      // cerca del borde de la vista, el lienzo se desplaza
      if (ev.clientX < r.left + 40) scrollEl.scrollLeft -= 14; else if (ev.clientX > r.right - 40) scrollEl.scrollLeft += 14;
      if (ev.clientY < r.top + 40) scrollEl.scrollTop -= 14; else if (ev.clientY > r.bottom - 40) scrollEl.scrollTop += 14;
    };
    const end = (commit: boolean) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      cancelDrag = null; edEl.classList.remove("moving");
      try { scrollEl.releasePointerCapture(pid); } catch { /* ya liberado */ }
      if (!started) return;
      justDragged = true; setTimeout(() => { justDragged = false; }, 0);
      if (!commit) { const prev = undoStack.pop(); if (prev) { doc = JSON.parse(prev); lastSnapKey = ""; } render(); return; }
      light();
      status(`${ids.length > 1 ? `${ids.length} tarjetas movidas` : "Tarjeta movida"} · solo en el lienzo: el orden de ejecución no cambió`, true);
    };
    const up = () => end(true), cancel = () => end(false);
    cancelDrag = () => end(false);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
  }
  // ---- pellizco con dos dedos: zoom alrededor del punto medio
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d0: number; z0: number } | null = null;
  const pinchGeom = () => { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; };
  listen(scrollEl, "pointerdown", e => {
    if (e.pointerType !== "touch") return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { cancelDrag?.(); pinching = true; pinch = { d0: pinchGeom().d, z0: VW.z }; }
  }, { capture: true });
  const touchMove = (e: PointerEvent) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size === 2) { const g = pinchGeom(), r = scrollEl.getBoundingClientRect(); setZoomAt(pinch.z0 * g.d / pinch.d0, g.cx - r.left, g.cy - r.top); }
  };
  const touchEnd = (e: PointerEvent) => { touches.delete(e.pointerId); if (touches.size < 2) { pinch = null; setTimeout(() => { if (touches.size < 2) pinching = false; }, 60); } };
  window.addEventListener("pointermove", touchMove, { signal: life.signal });
  window.addEventListener("pointerup", touchEnd, { signal: life.signal }); window.addEventListener("pointercancel", touchEnd, { signal: life.signal });

  listen(root, "pointerdown", e => {
    const t = e.target as HTMLElement;
    if (t.closest(".ed-mm") || t.closest(".ed-lz")) return;
    if (view === "flow" && t.closest(".ed-scroll") && (e.button === 1 || (e.button === 0 && spaceDown))) { e.preventDefault(); beginPan(e); return; }
    if (e.button !== 0 || pinching) return;
    const pc = t.closest<HTMLElement>(".pl-card[data-act=pal-card]");
    if (pc) { beginDrag(e, { card: CARDS[+pc.dataset.c!] }, pc); return; }
    const gr = t.closest<HTMLElement>("[data-grip]");                     // el asa ⠿ cambia el ORDEN de ejecución (solo en línea recta)
    if (gr) { const i = stepIdx(gr.dataset.grip); if (i > 0) beginDrag(e, { from: i }, gr.closest<HTMLElement>(".ed-node")!); return; }
    const nh = t.closest<HTMLElement>(".nd-hit");
    if (nh) { if (!e.shiftKey && !e.ctrlKey && !e.metaKey) beginMove(e, nh.dataset.id!); return; }   // con Mayús/Ctrl el clic solo (des)marca la tarjeta
    if (t.closest(".ed-scroll") && !t.closest(".ed-node,.ed-fplus button,.ed-con button,.ed-lab,.ed-lane input")) { if (e.shiftKey) beginMarquee(e); else beginPan(e); }
  });
  listen(scrollEl, "wheel", e => {
    if (e.ctrlKey || e.metaKey) {                                          // Ctrl + rueda (o pellizco del trackpad): zoom bajo el cursor
      e.preventDefault();
      const r = scrollEl.getBoundingClientRect();
      setZoomAt(VW.z * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025)), e.clientX - r.left, e.clientY - r.top);
      return;
    }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (scrollEl.scrollHeight > scrollEl.clientHeight + 1) return;          // si hay desplazamiento vertical propio, la rueda lo usa
    if (scrollEl.scrollWidth <= scrollEl.clientWidth) return;
    e.preventDefault(); scrollEl.scrollLeft += e.deltaY;
  }, { passive: false });
  listen(scrollEl, "scroll", () => { VW.sx = scrollEl.scrollLeft; VW.sy = scrollEl.scrollTop; saveViewSoon(); renderMini(); });
  listen(mmEl, "pointerdown", e => {                                       // minimapa: clic o arrastre para ir a esa parte
    e.preventDefault();
    const go = (ev: PointerEvent) => {
      const k = +(mmEl.dataset.k || 1), r = mmEl.getBoundingClientRect();
      scrollEl.scrollTo({ left: Math.max(0, ((ev.clientX - r.left) / k) * VW.z - scrollEl.clientWidth / 2), top: Math.max(0, ((ev.clientY - r.top) / k) * VW.z - scrollEl.clientHeight / 2) });
    };
    go(e);
    const mv = (ev: PointerEvent) => go(ev), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  });
  document.addEventListener("keyup", e => { if (e.code === "Space") { spaceDown = false; scrollEl.classList.remove("pan-ready"); } }, { signal: life.signal });
  window.addEventListener("blur", () => { spaceDown = false; scrollEl.classList.remove("pan-ready"); }, { signal: life.signal });
  const onResize = () => { if (pop) placePop(root.querySelector(".ed-pop") as HTMLElement, pop.anchor); };
  window.addEventListener("resize", onResize, { signal: life.signal });

  // ================================================================ arranque
  syncLive(); askRuns();
  render();
  if (!template) { nameIn.focus(); nameIn.select(); }
  else scrollEl.focus({ preventScroll: true });

  const handle: EditorHandle = {
    close,
    update(h) {
      host = { ...host, ...h };
      if (h.codeApproved) approvedSet = new Set(h.codeApproved);
      if (closed) return;
      if (h.running || h.bots) syncLive();
      const inForm = formEl.contains(document.activeElement);
      problems = computeProblems(); renderHead(); renderTabs();
      if (view === "flow") renderCanvas(); else renderVars();
      if (!inForm) renderForm(); else updateFormErrors();
      renderProblems();
    },
    saved(ok, error) {
      if (closed) return;
      const sent = pending; pending = null;
      if (ok && sent) {
        base = sent; savedSnap = JSON.stringify(doc); banner = null;
        if (!host.templates.some(t => t.id === sent.id)) host = { ...host, templates: [...host.templates, sent] };
        status(`Guardado · versión ${sent.version}`);
        render();
        if (closeAfterSave) { closeAfterSave = false; close(); }
      } else {
        closeAfterSave = false; banner = error || "el host rechazó la plantilla sin dar motivo";
        status("No se guardó"); render();
      }
    },
    tested(r) {
      if (closed) return;
      const tg = testing; testing = null;
      const fl = doc.flows.find(f => f.id === (tg?.flowId ?? r.flow)) ?? doc.flows.find(f => f.name === r.flow) ?? flow();
      const recs = new Map<string, RunStepRecord[]>();
      for (const x of r.steps) { const a = recs.get(x.id); if (a) a.push(x); else recs.set(x.id, [x]); }
      for (const id of recs.keys()) turnSel.delete(id);
      tests.set(fl.id, { ok: r.ok, error: r.error, upTo: tg?.upTo, recs, sigs: tg?.sigs ?? sigsOf(fl) });
      const skipped = new Set(r.steps.filter(x => x.skipped).map(x => x.id)).size, errs = r.steps.filter(x => x.status === "error");
      if (r.ok && !errs.length) status(`Prueba lista: ${recs.size} ${recs.size === 1 ? "tarjeta" : "tarjetas"}${skipped ? ` · ${skipped} no se ${skipped === 1 ? "ejecutó" : "ejecutaron"} porque escriben o envían` : ""}. Elige una tarjeta y abre «Datos», o usa { } para reutilizar sus campos.`);
      else status(`La prueba falló${errs[0] ? ` en «${errs[0].title}»` : ""}: ${oneLine(r.error ?? errs[0]?.error ?? "sin detalle", 120)}`);
      if (sel && formOpen && fl === flow() && r.steps.some(x => x.id === sel)) formTab = "data";
      render();
    },
    runEvent(e) {
      if (closed || !base) return;
      if (e.type === "run:start") { if (e.templateId === base.id) { live.set(e.botId, ""); activas.set(e.botId, new Map()); } }
      else if (e.type === "run:step") {
        if (live.has(e.botId)) {
          const a = activas.get(e.botId) ?? activas.set(e.botId, new Map()).get(e.botId)!;
          if (e.status === "start") {
            live.set(e.botId, e.step.id);
            if (!e.rama) for (const [k, v] of a) if (!v) a.delete(k);   // fuera de un paralelo corre una a la vez: la nueva reemplaza a la anterior aunque no llegue su «terminó»
            a.set(e.step.id, e.rama ?? "");
          }
          else a.delete(e.step.id);                                    // terminó (bien, con error o saltada): deja de verse en curso; las demás ramas siguen encendidas
        }
      }
      else if (e.type === "run:end") { activas.delete(e.botId); if (live.delete(e.botId)) { on.loadRuns?.(e.botId); setTimeout(() => { if (!closed) on.loadRuns?.(e.botId); }, 900); } }
      paintLive(); renderRunBar();
    },
    codeChanged(flowId, stepId, code) {
      if (closed) return;
      const s = doc.flows.find(x => x.id === flowId)?.steps.find(x => x.id === stepId); if (!s || s.kind !== "code") return;
      if (String(R(s).code ?? "") === code) return;
      mutate(() => { R(s).code = code; });
      status("Código actualizado desde la pestaña · queda pendiente de aprobación", true);
    },
    get dirty() { return isDirty(); },
  };
  if (location.protocol.startsWith("http")) (window as unknown as { __editor?: EditorHandle }).__editor = handle;   // solo test/preview.html
  return handle;
}
