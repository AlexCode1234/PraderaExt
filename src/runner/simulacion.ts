import * as os from "node:os";
import * as fs from "node:fs";
import * as path from "node:path";
import * as SIM from "../../media/video/pradera-simulacion.js";
import { findBrowser, launchBrowser, closeBrowser, rmProfile, type Launched } from "./video";
import { parseGuion, catalogo, validarGuion, docSimulacion, revisarSimulacion, usaSimulacion3d, MAX_ESCENAS_ANIMADAS, ESTILOS_VISUALES, type EstiloVisual, type Catalogo, type Guion } from "./guion";
import ZONAS from "../../media/video/zonas.json";
import { rotuloEntero } from "./guionEditorial";
import { fuenteKit, activosKit } from "./kitAnimacion";
import { placeholderImagen, type NivelDirector, type PlanDireccion, type PlanImagen } from "./director";

/**
 * FORMATO «simulacion» (2026-11-21): una recreación por código del MECANISMO de la noticia, como gancho del video (p. ej. «neuronas en un chip aprenden a
 * jugar pong» → un pong donde la paleta falla, llega una señal de error visible y en las jugadas siguientes acierta).
 *
 *   escena: {formato:"simulacion", datos:{idea, codigo, rotulo?, estilo?:"2d"|"3d", semilla?}}
 *   codigo = CUERPO de dibujar(ctx, t, w, h, paleta, azar) (2d) o dibujar(THREE, escena, camara, t, w, h, paleta, azar) (3d); función pura de t.
 *
 * Quién lo escribe: el Director de arte, si en los datos viene una «Idea de recreación», puede pedir UNA escena simulacion (idea + rótulo, sin código);
 * el código lo escribe después un paso de modelo FUERTE (los peldaños sol/astra de la escalera del Director) con un contrato estricto y dos ejemplos.
 * Si el código no pasa la validación (pre-chequeo de tokens + render de prueba en la caja) se le devuelve el motivo, hasta 2 reintentos; después la escena
 * CAE a una imagen local (si hay generación y cupo) o a un «bloque» con el rótulo. El video nunca se rompe: si en el render la caja falla, la escena dibuja
 * ese mismo respaldo (media/video/pradera-simulacion.js).
 *
 * SEGURIDAD: el código es de una IA y corre en el PC del usuario. Solo dentro de un iframe sandbox (allow-scripts, sin allow-same-origin) con CSP
 * default-src 'none' y sin 'unsafe-eval', en un Worker con OffscreenCanvas; la página que lo aloja ya no tiene red. Ver la cabecera de pradera-simulacion.js.
 */

import { revisarCodigoReparto, llamadaReparto, type ProduccionCaja } from "./produccion/reparto";
export const LIMITES_SIMULACION = SIM.LIMITES;
export const prechequeoSimulacion = SIM.prechequeo;
export const azarSimulacion = SIM.azarDe;
export const ESTILOS_SIMULACION = ["2d", "3d"] as const;
export const MAX_SIMULACIONES = 1;
/** Reintentos del paso que escribe el código (además del primer intento). */
export const REINTENTOS_SIMULACION = 2;

export interface DatosSimulacion { idea: string; codigo?: string; rotulo?: string; estilo?: "2d" | "3d"; semilla?: number }
export interface MedidasSimulacion { ms: number[]; varianza: number[]; cambio: number[]; firmas: string[]; total: number; /** Ocupación media de cada zona libre (0-1). */ zona?: number[]; /** Fracción de instantes con cambio ≥ movMin en 0,2 s y el cambio de cada uno. */ movimiento?: number | null; movCambio?: number[]; /** r8: avisos que no rechazan (ver ResultadoSimulacion.avisos). */ avisos?: string[]; registro?: unknown }
export interface ValidacionSimulacion { ok: boolean; errores: string[]; medidas: MedidasSimulacion & { /** r9: el código corre (sin excepción, topes de tiempo, sin cuadros vacíos, algo cambia); lo que falte es estilo. */ ejecuta?: boolean } }
export interface CajaZona { x: number; y: number; w: number; h: number; nombre?: string }
export interface SpecSimulacion { codigo: string; estilo?: "2d" | "3d"; semilla?: number | string; w?: number; h?: number; len?: number; paleta?: Record<string, string>; k?: number; /** Producción de la corrida (reparto, paleta, escenario, franja del subtítulo, cortes): la fija el host en la caja. */ produccion?: ProduccionCaja; /** Cajas (unidades lógicas) donde va el texto de la escena y el subtítulo: la prueba falla si la animación las ocupa. */ zonaLibre?: CajaZona[] }

// ---------------------------------------------------------------- ejemplos (son parte del contrato y del test: los dos pasan la validación real)
/** Pong que aprende: la paleta falla dos veces, una señal de error roja sube de la cancha al chip, y desde la tercera jugada acierta (el error se achica a la mitad cada vez). */
export const EJEMPLO_PONG = `var P = 1.0, T0 = 0.3, top = h * 0.48, bot = h * 0.72, pw = 230, ph = 28, r = 26, L = 90, R = w - 90;
var xs = [], as = [];
for (var i = 0; i < 12; i++) { xs.push(L + 120 + azar() * (R - L - 240)); as.push(L + 120 + azar() * (R - L - 240)); }
var off = function (k) { return 330 * Math.pow(0.5, k) * (k % 2 ? -1 : 1); };
var falla = function (k) { return Math.abs(off(k)) > pw / 2 + r; };
var ease = function (u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
var k = t < T0 ? 0 : Math.floor((t - T0) / P), u = t < T0 ? 0 : (t - T0) / P - k;
var cx0 = w * 0.16, cx1 = w * 0.84, cy0 = h * 0.285, cy1 = h * 0.375, cols = 6, rows = 3;
var ultimoError = -9;
for (var q = 0; q <= k; q++) { var tm = T0 + q * P + P * 0.5; if (falla(q) && t >= tm) ultimoError = tm; }
var dE = t - ultimoError, rojo = dE >= 0.35 && dE < 1.1 ? 1 - (dE - 0.35) / 0.75 : 0;
var aciertos = 0;
for (var a = 0; a < k + (u >= 0.5 ? 1 : 0); a++) if (!falla(a)) aciertos++;
// cancha
ctx.strokeStyle = paleta.tenue; ctx.lineWidth = 6; ctx.globalAlpha = 0.55; ctx.strokeRect(L - 30, top - 50, R - L + 60, bot - top + 210); ctx.globalAlpha = 1;
// chip: neuronas conectadas; se encienden en rojo con la señal de error y en el acento al aprender
for (var c = 0; c < cols; c++) for (var f = 0; f < rows; f++) {
  var nx = cx0 + (cx1 - cx0) * c / (cols - 1), ny = cy0 + (cy1 - cy0) * f / (rows - 1), fase = azar() * 6.28;
  if (c < cols - 1) { ctx.strokeStyle = paleta.tenue; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(cx0 + (cx1 - cx0) * (c + 1) / (cols - 1), cy0 + (cy1 - cy0) * ((f + 1) % rows) / (rows - 1)); ctx.stroke(); }
  var brillo = 0.35 + 0.25 * Math.sin(t * 5 + fase) + 0.4 * Math.min(1, aciertos / 3);
  ctx.globalAlpha = 1; ctx.fillStyle = rojo > 0 ? paleta.acento2 : paleta.acento; ctx.globalAlpha = Math.max(0.2, Math.min(1, rojo > 0 ? rojo : brillo));
  ctx.beginPath(); ctx.arc(nx, ny, 34, 0, 6.2832); ctx.fill();
}
ctx.globalAlpha = 1;
// paleta: va hacia donde cree que cae la pelota; su error se achica a la mitad en cada jugada
var desde = k === 0 ? w / 2 : xs[k - 1] + off(k - 1), hasta = xs[k] + off(k), px = desde + (hasta - desde) * ease(u / 0.42);
ctx.fillStyle = paleta.texto; ctx.fillRect(px - pw / 2, bot + r, pw, ph);
// pelota
var bx, by, alfa = 1;
if (u < 0.5) { bx = as[k] + (xs[k] - as[k]) * (u / 0.5); by = top + (bot - top) * (u / 0.5); }
else if (!falla(k)) { bx = xs[k] + (as[k + 1] - xs[k]) * ((u - 0.5) / 0.5); by = bot - (bot - top) * ((u - 0.5) / 0.5); }
else { var v = (u - 0.5) / 0.5; bx = xs[k] + (xs[k] - as[k]) * 0.5 * v; by = bot + 420 * v; alfa = 1 - v; }
ctx.globalAlpha = alfa; ctx.fillStyle = paleta.acento; ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1;
// la señal de error sube de la cancha al chip; un acierto deja un destello
if (falla(k) && u >= 0.5) {
  var d = (u - 0.5) * P, y1 = bot - (bot - cy1) * Math.min(1, d / 0.35);
  ctx.strokeStyle = paleta.acento2; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(xs[k], bot + r); ctx.lineTo(xs[k], y1); ctx.stroke();
  ctx.fillStyle = paleta.acento2; ctx.font = "bold 76px sans-serif"; ctx.textAlign = "center"; ctx.fillText("ERROR", xs[k], bot + 170);
}
if (!falla(k) && u >= 0.5 && u < 0.85) { var g2 = (u - 0.5) / 0.35; ctx.strokeStyle = paleta.acento; ctx.lineWidth = 10; ctx.globalAlpha = 1 - g2; ctx.beginPath(); ctx.arc(xs[k], bot + r, 40 + 160 * g2, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1; }
ctx.fillStyle = paleta.texto; ctx.font = "bold 60px sans-serif"; ctx.textAlign = "center"; ctx.fillText("aciertos " + aciertos, w / 2, bot + 330);`;

/** Partículas que se agrupan: 180 puntos sueltos que, con el tiempo, encuentran a su grupo y se enlazan con sus vecinos. */
export const EJEMPLO_PARTICULAS = `var N = 180, G = 4, ease = function (u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
var centros = [[w * 0.3, h * 0.38], [w * 0.7, h * 0.42], [w * 0.36, h * 0.64], [w * 0.68, h * 0.66]];
var colores = [paleta.acento, paleta.acento2, paleta.texto, paleta.tenue];
var p = ease((t - 0.4) / 2.6), pts = [];
for (var i = 0; i < N; i++) {
  var x0 = azar() * w, y0 = h * 0.18 + azar() * h * 0.64, gr = i % G, ang = azar() * 6.2832, rad = 40 + azar() * 150, vel = 0.6 + azar() * 0.8;
  var lx = x0 + Math.sin(t * vel + ang) * 60, ly = y0 + Math.cos(t * vel * 0.8 + ang) * 60;
  var gx = centros[gr][0] + Math.cos(ang + t * 0.5) * rad, gy = centros[gr][1] + Math.sin(ang + t * 0.5) * rad;
  pts.push([lx + (gx - lx) * p, ly + (gy - ly) * p, gr]);
}
ctx.lineWidth = 3;
for (var a = 0; a < N; a++) for (var b = a + G; b < Math.min(N, a + G * 4); b += G) {
  var dx = pts[a][0] - pts[b][0], dy = pts[a][1] - pts[b][1], d2 = dx * dx + dy * dy;
  if (d2 < 22000) { ctx.strokeStyle = colores[pts[a][2]]; ctx.globalAlpha = 0.5 * p; ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); ctx.stroke(); }
}
ctx.globalAlpha = 1;
for (var j = 0; j < N; j++) { ctx.fillStyle = colores[pts[j][2]]; ctx.beginPath(); ctx.arc(pts[j][0], pts[j][1], 12 + 6 * p, 0, 6.2832); ctx.fill(); }`;

export const EJEMPLOS_SIMULACION = [
  { idea: "Neuronas en un chip aprenden a jugar pong: la paleta falla, llega una señal de error y en las jugadas siguientes acierta.", rotulo: "Cada *error* le enseña al chip", estilo: "2d" as const, codigo: EJEMPLO_PONG },
  { idea: "Células sueltas que se reconocen y se agrupan en tejidos.", rotulo: "Se buscan y se *agrupan*", estilo: "2d" as const, codigo: EJEMPLO_PARTICULAS },
];

// ---------------------------------------------------------------- «Idea de recreación» del dossier
/** El texto de la sección «Idea de recreación» del dossier de investigación (en `datos` o en el tema); "" si no viene. */
export function ideaDeRecreacion(fuente: unknown): string {
  const txt = typeof fuente === "string" ? fuente : fuente === undefined || fuente === null ? "" : JSON.stringify(fuente).replace(/\\n/g, "\n").replace(/\\"/g, "\"");
  const m = /(?:^|\n)\s*(?:#{1,6}\s*)?(?:\*\*)?\s*Idea de recreaci[óo]n\s*(?:\*\*)?\s*:?\s*\n?([\s\S]*?)(?=\n\s*#{1,6}\s|\n\s*\*\*[^\n]+\*\*\s*\n|$)/i.exec(txt);
  return m ? m[1].replace(/[\s"}\]]+$/, "").trim().slice(0, 1500) : "";
}

// ---------------------------------------------------------------- contrato para el Director (docGuionVideo) y para el paso que escribe el código
export { docSimulacion, revisarSimulacion, usaSimulacion3d };

export function promptSistemaSimulacion(): string {
  const ej = EJEMPLOS_SIMULACION.map((e, i) => `EJEMPLO ${i + 1} · idea: ${e.idea}\n{"codigo": ${JSON.stringify(e.codigo)}, "respaldo": "wide cinematic shot, 35mm lens, soft rim light, blue hour, teal and amber palette, subtle film grain"}`).join("\n\n");
  return [
    "Escribes el CÓDIGO de una escena «simulacion» de un video corto: una recreación por código del MECANISMO de una noticia. Lo que dibujes es el gancho: tiene que entenderse en 2 segundos sin leer.",
    "CONTRATO (estricto):",
    "- Entregas SOLO un objeto JSON: {\"codigo\":\"<cuerpo de la función>\",\"respaldo\":\"<prompt de imagen en INGLÉS para el respaldo: encuadre, lente, luz, hora, paleta y textura; sin texto, logos ni personas>\"}.",
    "- «codigo» es el CUERPO (sin la firma) de function dibujar(ctx, t, w, h, paleta, azar) en JavaScript ES5/ES2015 sin módulos. ctx = CanvasRenderingContext2D en unidades lógicas: w x h (1080 x 1920 en 9:16). El fondo ya viene pintado con paleta.fondo.",
    "- Variante 3d (solo si se pide estilo 3d): cuerpo de function dibujar(THREE, escena, camara, t, w, h, paleta, azar); escena y cámara (PerspectiveCamera 40°, en [0,0,10] mirando al origen) son NUEVAS en cada cuadro: agrega mallas y luces a «escena»; el motor renderiza.",
    "- FUNCIÓN PURA de t (segundos desde el inicio de la escena): el mismo t dibuja siempre el mismo cuadro. Nada de estado entre llamadas, ni Math.random, ni Date, ni relojes. Si necesitas una historia (falla → señal de error → acierta), calcúlala desde t con fórmulas o con un bucle de pasos fijos que empiece en 0.",
    "- azar() = PRNG con semilla; da la MISMA secuencia en cada cuadro: úsalo para posiciones iniciales estables. paleta = {fondo, texto, acento, acento2, tenue, tarjeta} (colores CSS del estilo del video): usa SOLO esos colores.",
    `- Cada cuadro debe dibujarse en menos de ${SIM.LIMITES.msCuadro} ms: máximo ~300 elementos, sin bucles anidados grandes. Elementos GRANDES (se ve en un teléfono), contraste alto, movimiento claro en todo momento (nunca quieto, nunca vacío).`,
    "- Prohibido (se rechaza sin ejecutar): fetch, XMLHttpRequest, WebSocket, import, require, process, eval, Function(, document., window, parent., top., self., globalThis, localStorage, indexedDB, postMessage, setTimeout, setInterval, requestAnimationFrame, Math.random, Date, performance. El código corre aislado y sin red.",
    "- Texto: el texto de la escena (rótulo, titular o dato) lo pone el motor como CAPA encima, en la franja libre de arriba; abajo va el subtítulo. Si el pedido trae ZONAS LIBRES, NO dibujes el sujeto ni nada importante dentro de ellas (la prueba mide cuánto las ocupas y rechaza más del 30 %); si no las trae, deja libre el 26 % superior. Tú puedes poner a lo más 1-2 palabras grandes dentro de la simulación (ctx.font = \"bold 72px sans-serif\"), lejos de los bordes (90 px de margen).",
    "- El SUJETO actúa: un objeto, personaje, máquina, diagrama que se arma, partículas o un mundo que hace algo visible en cada momento. El texto es capa, no el sujeto: no hagas una tarjeta de texto ni muevas solo el fondo.",
    "- Muestra el MOMENTO ATRAPANTE de la idea con claridad (el antes, el cambio y el después) en la duración de la escena.",
    ej,
  ].join("\n");
}

/** «TÉCNICA DE LA ESCENA: collage (fotos), kit (personaje)»: la lee el motor para darle al animador sus skills animacion-* (contextoCapacidades.idsSkillsAnimacion). */
export function lineaTecnica(t: TecnicaEscena[]): string {
  const por = new Map<string, string[]>(); for (const x of t) { const k = String(x.tecnica).trim().toLowerCase(); if (k) por.set(k, [...(por.get(k) ?? []), x.elemento]); }
  return `TÉCNICA DE LA ESCENA: ${[...por].map(([k, el]) => `${k} (${el.filter(Boolean).join(", ")})`).join(", ")}. Úsala con el kit PK (sus skills animacion-* traen la API y ejemplos que corren en la caja).`;
}
export function promptUsuarioSimulacion(p0: PedidoSimulacion, errores: string[] = [], previo = ""): string {
  const p = pedidoReal(p0);
  const L = [`IDEA: ${p.idea}`, `Duración de la escena: ${p.dur ?? 5} s. Estilo: ${p.estilo ?? "2d"}. Aspecto: ${p.aspecto ?? "9:16"} (w x h lógicos: ${p.aspecto === "16:9" ? "1920 x 1080" : p.aspecto === "1:1" ? "1080 x 1080" : p.aspecto === "4:5" ? "1080 x 1350" : "1080 x 1920"}).`];
  if (p.accion) L.push(`ACCIÓN DEL STORYBOARD${p.escena ? ` (escena ${p.escena})` : ""}: SUJETO = ${p.accion.sujeto}. QUÉ HACE = ${p.accion.que_hace}. MOMENTO CLAVE (lo que el público tiene que ver sí o sí) = ${p.accion.momento_clave}.`);
  if (p.interaccion) L.push(`INTERACCIÓN (cómo se relacionan los sujetos): ${p.interaccion}`);
  // estilo visual global «limpio» = técnica «estilo-limpio» de TODA la escena: así el motor le carga al animador la skill animacion-estilo-limpio (idsSkillsAnimacion)
  const tecs = [...(p.tecnicas ?? []), ...(p.visual === "limpio" && !p.tecnicas?.some(t => t.tecnica === "estilo-limpio") ? [{ tecnica: "estilo-limpio", elemento: "todo el video" }] : [])];
  if (tecs.length) L.push(lineaTecnica(tecs));
  if (p.camara || p.luz) L.push(`CÁMARA Y LUZ (las pone tu dibujo: no hay otra cámara encima): ${[p.camara ? `cámara ${p.camara}` : "", p.luz ? `luz ${p.luz}` : ""].filter(Boolean).join(" · ")}.`);
  if (p.capa?.texto) L.push(`Texto que el motor pone ENCIMA como capa (${p.capa.tipo}; no lo repitas): ${p.capa.valor ? `${p.capa.valor} · ` : ""}${p.capa.texto}`);
  else if (p.rotulo) L.push(`Rótulo que pone el motor (no lo repitas): ${p.rotulo}`);
  const z = (c: CajaZona) => `x ${Math.round(c.x)}–${Math.round(c.x + c.w)}, y ${Math.round(c.y)}–${Math.round(c.y + c.h)}`;
  if (p.zonas && p.util) L.push(textoComposicion(p.util, p.zonas, { gancho: !!p.gancho, borrador: !!p.borrador, dur: p.dur ?? 5, h: (TAM[p.aspecto ?? "9:16"] ?? TAM["9:16"])[1], cortesHost: !!p.produccion?.cortes, ...(p.produccion?.banda ? { banda: p.produccion.banda, suelo: p.produccion.suelo } : {}) }));
  else if (p.zonas) L.push(`ZONAS LIBRES (no pongas el sujeto ahí; a lo más 30 % ocupado): texto de la escena ${z(p.zonas.texto)} · subtítulo ${z(p.zonas.subtitulos)}. El sujeto vive en la banda del medio (y ${Math.round(p.zonas.texto.y + p.zonas.texto.h)}–${Math.round(p.zonas.subtitulos.y)}).`);
  if (p.visual === "limpio") L.push(textoEstiloLimpio(p));
  if (p.tecnica) L.push(`TÉCNICA POR ELEMENTO (la decidió el Director de arte; respétala):\n${p.tecnica}`);
  if (p.bloqueo) L.push(`BLOQUEO DEL ANIMATIC (borrador barato que ya aprobó la puerta: respeta quién está dónde y cuándo pasa cada cosa, y súbele el nivel: tamaño, acabado, actuación, cortes de plano):\n${p.bloqueo.slice(0, 3500)}`);
  if (p.paleta || p.trazo) L.push(`COHERENCIA CON EL RESTO DEL VIDEO (todas las escenas la comparten): ${p.paleta ? `paleta ${JSON.stringify(p.paleta)} (usa paleta.<clave>, no escribas colores propios)` : ""}${p.trazo ? `; grosor de trazo ctx.lineWidth = ${p.trazo} en TODO contorno y línea (ctx.lineCap = "round"), rellenos planos, sin degradados` : ""}.`);
  if (p.contexto) L.push(`IDEA DE RECREACIÓN DEL DOSSIER (elementos, reglas, qué cambia en el tiempo, momento atrapante):\n${p.contexto}`);
  if (errores.length) L.push(`Tu código anterior NO pasó la validación (se probó en la caja). Corrige TODO esto y devuelve el JSON completo otra vez:\n- ${errores.slice(0, 8).join("\n- ")}${previo ? `\nTu código anterior:\n${previo.slice(0, 5000)}` : ""}`);
  return L.join("\n\n");
}

/** El código que entregó el modelo: {"codigo"} en JSON, un bloque ```js``` o el texto tal cual. */
export function extraerCodigo(texto: string): { codigo: string; respaldo?: string } {
  const t = String(texto ?? "").trim();
  try { const o = parseGuion(t) as Record<string, unknown>; if (o && typeof o === "object" && typeof o.codigo === "string") return { codigo: o.codigo.trim(), ...(typeof o.respaldo === "string" && o.respaldo.trim() ? { respaldo: o.respaldo.trim() } : {}) }; } catch { /* no es JSON */ }
  const f = /```(?:js|javascript)?\s*\n([\s\S]*?)```/i.exec(t);
  return { codigo: (f ? f[1] : t).trim() };
}

// ---------------------------------------------------------------- validación real (render de prueba en la caja, en el Chrome sin cabeza del motor)
const media = (explicit?: string): string => {
  const c = [explicit, path.join(__dirname, "..", "media", "video"), path.join(__dirname, "..", "..", "media", "video"), path.join(process.cwd(), "media", "video")].filter((x): x is string => !!x);
  const hit = c.find(d => fs.existsSync(path.join(d, "pradera-simulacion.js")));
  if (!hit) throw new Error("No encuentro media/video/pradera-simulacion.js. Reinstala la extensión.");
  return hit;
};
export interface MedidaOjo { t: number; mov: number | null; zonas: number[] }
export interface HojaOjo { png: string; medidas: MedidaOjo[]; ancho: number; alto: number }
/** Umbrales de la caja que se pueden aflojar (animatic barato): `movPares: 0` = no exige movimiento-real; `zonaMax` = ocupación tolerada de las franjas libres. */
export interface OpcionesValidar { movPares?: number; zonaMax?: number }
export interface Validador { validar(spec: SpecSimulacion, o?: OpcionesValidar): Promise<ValidacionSimulacion>;
  /** Regla «composicion»: cuadros cada `dt` s en una grilla de celdas (tercios, bordes cortados, cortes de plano, movimiento). Opcional: los dobles de prueba pueden no tenerlo. */
  medir?(spec: SpecSimulacion, o?: { dt?: number; excluir?: CajaZona[]; alto?: number }): Promise<MedidaComposicion>; cuadros(spec: SpecSimulacion, tiempos: number[]): Promise<string[]>; /** Ojo del animador: hoja de 5 cuadros (PNG data:URL) con las zonas libres marcadas y lo medido en cada uno. */ hoja(spec: SpecSimulacion, o?: { cuadros?: number; ancho?: number }): Promise<HojaOjo>; cerrar(): Promise<void> }
/**
 * Abre UN navegador para validar (y reusa la página para los reintentos). La página no tiene red (intercepción + modo sin conexión) y solo trae la caja:
 * el código corre en el iframe sandbox → Worker, nunca en esta página.
 */
export async function abrirValidador(o: { browser?: string; assetsDir?: string; /** Banderas extra de Chrome (por defecto ninguna). */ args?: string[] } = {}): Promise<Validador> {
  const exe = findBrowser(o.browser);
  if (!exe) throw new Error("Para validar la simulación hace falta Google Chrome o Microsoft Edge instalado.");
  const dir = media(o.assetsDir), src = fs.readFileSync(path.join(dir, "pradera-simulacion.js"), "utf8");
  let three: string | undefined;
  const live: { browser?: Launched; profile?: string } = {};
  const b = await launchBrowser(exe, live, () => false, undefined, "validar la simulación", false, o.args ?? []);
  const page = await b.newPage();
  await page.setRequestInterception(true);
  page.on("request", r => { const u = r.url(); if (u.startsWith("data:") || u.startsWith("blob:") || u.startsWith("about:")) void r.continue().catch(() => undefined); else void r.abort("blockedbyclient").catch(() => undefined); });
  await page.setOfflineMode(true);
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body><script>${src.replace(/<\/script/gi, "<\\/script")}</script></body></html>`, { waitUntil: "load" });
  await page.evaluate((k: string) => { (window as unknown as { PRADERA_KIT_SRC?: string }).PRADERA_KIT_SRC = k; }, fuenteKit(dir));       // el kit PK va en toda caja que abra esta página
  const conKit = <T extends SpecSimulacion>(spec: T): T & { kitActivos?: ReturnType<typeof activosKit> } => { const a = activosKit(spec.codigo, dir); return Object.keys(a).length ? { ...spec, kitActivos: a } : spec; };
  const conThree = (spec: SpecSimulacion) => conKit(spec.estilo === "3d" ? { ...spec, three: (three ??= fs.readFileSync(path.join(dir, "vendor", "pradera-three.js"), "utf8")) } : spec);
  return {
    validar: (spec, ov) => page.evaluate((s, x) => (window as unknown as { PraderaSimulacion: { validar(a: unknown, b?: unknown): Promise<ValidacionSimulacion> } }).PraderaSimulacion.validar(s, x ?? undefined), conThree(spec) as never, (ov ?? null) as never),
    medir: async (spec, om) => {
      const w = spec.w ?? 1080, h = spec.h ?? 1920, dt = om?.dt ?? COMPOSICION.dt, cols = Math.round(w / COMPOSICION.celda), rows = Math.round(h / COMPOSICION.celda);
      const cuadros = await page.evaluate(async (s: SpecSimulacion & { three?: string }, x: { dt: number; cols: number; rows: number; w: number; h: number }) => {
        const S = (window as unknown as { PraderaSimulacion: { crearCaja(c: string, o: unknown): Promise<{ cuadro(t: number, p: unknown): Promise<{ bmp: ImageBitmap }>; cerrar(): void }> } }).PraderaSimulacion;
        const paleta = s.paleta ?? { fondo: "#000", texto: "#fff", acento: "#fb0", acento2: "#e33", tenue: "#888", tarjeta: "#222" };
        const hx = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(paleta.fondo ?? "").trim()), hh = hx ? (hx[1].length === 3 ? hx[1].replace(/(.)/g, "$1$1") : hx[1]) : "000000";
        const fondo = [parseInt(hh.slice(0, 2), 16), parseInt(hh.slice(2, 4), 16), parseInt(hh.slice(4, 6), 16)];
        const SP = S as unknown as { produccionDeCaja?(sp: unknown): unknown };
        const caja = await S.crearCaja(s.codigo, { estilo: s.estilo, three: s.three, activos: (s as { kitActivos?: unknown }).kitActivos, produccion: SP.produccionDeCaja ? SP.produccionDeCaja(s) : undefined }), out: Array<{ t: number; mascara: string; lum: number[] }> = [];
        const c = document.createElement("canvas"); c.width = x.cols; c.height = x.rows; const g = c.getContext("2d", { willReadFrequently: true })!; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
        try {
          const len = Number(s.len) || 5;
          // FONDO DE REFERENCIA por celda (2026-11-28): con producción, el host dibuja el escenario solo (rayas, viñeta, piso, zócalo) y cada celda se compara con
          // SU fondo; antes un solo color de referencia hacía que la viñeta de los bordes se leyera como «pieza cortada» (94-100 % de los cuadros, sin nada cortado)
          let fondoCelda: Uint8ClampedArray | null = null;
          if ((s as { produccion?: unknown }).produccion) { const r0 = await caja.cuadro(0, { w: x.w, h: x.h, k: 0.25, paleta, semilla: s.semilla, soloFondo: true }); g.clearRect(0, 0, x.cols, x.rows); g.drawImage(r0.bmp, 0, 0, x.cols, x.rows); try { r0.bmp.close(); } catch { /* nada */ } fondoCelda = g.getImageData(0, 0, x.cols, x.rows).data.slice(); }
          for (let i = 0; i * x.dt <= len + 1e-6; i++) {
            const t = Math.round(i * x.dt * 1000) / 1000, { bmp } = await caja.cuadro(t, { w: x.w, h: x.h, k: 0.25, paleta, semilla: s.semilla });
            g.clearRect(0, 0, x.cols, x.rows); g.drawImage(bmp, 0, 0, x.cols, x.rows); try { bmp.close(); } catch { /* nada */ }
            const d = g.getImageData(0, 0, x.cols, x.rows).data, n = x.cols * x.rows, lum: number[] = new Array(n);
            let ref = fondo, m = "";
            const dif = (k: number, r: number[]) => fondoCelda ? Math.max(Math.abs(d[k * 4] - fondoCelda[k * 4]), Math.abs(d[k * 4 + 1] - fondoCelda[k * 4 + 1]), Math.abs(d[k * 4 + 2] - fondoCelda[k * 4 + 2])) > 40 : Math.max(Math.abs(d[k * 4] - r[0]), Math.abs(d[k * 4 + 1] - r[1]), Math.abs(d[k * 4 + 2] - r[2])) > 40;
            let cuenta = 0; for (let k = 0; k < n; k++) if (dif(k, ref)) cuenta++;
            if (!fondoCelda && cuenta > n * 0.85) {       // fondo pintado encima (papel, foto): el fondo real es el color más repetido
              const h2: Record<string, number> = {}; let mejor = "", mv = 0;
              for (let k = 0; k < n; k++) { const q = `${d[k * 4] >> 5},${d[k * 4 + 1] >> 5},${d[k * 4 + 2] >> 5}`; h2[q] = (h2[q] ?? 0) + 1; if (h2[q] > mv) { mv = h2[q]; mejor = q; } }
              ref = mejor.split(",").map(v => Number(v) * 32 + 16);
            }
            for (let k = 0; k < n; k++) { m += dif(k, ref) ? "1" : "0"; lum[k] = Math.round(0.2126 * d[k * 4] + 0.7152 * d[k * 4 + 1] + 0.0722 * d[k * 4 + 2]); }
            out.push({ t, mascara: m, lum });
          }
        } finally { caja.cerrar(); }
        return out;
      }, conThree(spec) as never, { dt, cols, rows, w, h });
      return medirComposicion(cuadros, { cols, rows, w, h, dt, ...(om?.excluir ? { excluir: om.excluir } : {}), ...(om?.alto ? { alto: om.alto } : {}) });
    },
    /** Firmas de píxeles de los cuadros en `tiempos` (para el determinismo). */
    cuadros: (spec, tiempos) => page.evaluate(async (s: SpecSimulacion & { three?: string }, ts: number[]) => {
      const S = (window as unknown as { PraderaSimulacion: { crearCaja(c: string, o: unknown): Promise<{ cuadro(t: number, p: unknown): Promise<{ bmp: ImageBitmap }>; cerrar(): void }> } }).PraderaSimulacion;
      const caja = await S.crearCaja(s.codigo, { estilo: s.estilo, three: s.three, activos: (s as { kitActivos?: unknown }).kitActivos }), out: string[] = [];
      try {
        for (const t of ts) {
          const { bmp } = await caja.cuadro(t, { w: s.w ?? 1080, h: s.h ?? 1920, k: s.k ?? 0.25, paleta: s.paleta ?? { fondo: "#000", texto: "#fff", acento: "#fb0", acento2: "#e33", tenue: "#888", tarjeta: "#222" }, semilla: s.semilla });
          const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(bmp, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height).data; let h = 0x811c9dc5; for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 0x01000193); }
          out.push((h >>> 0).toString(16));
        }
      } finally { caja.cerrar(); }
      return out;
    }, conThree(spec) as never, tiempos),
    hoja: (spec, oh) => page.evaluate((s, x) => (window as unknown as { PraderaSimulacion: { hojaOjo(a: unknown, b: unknown): Promise<HojaOjo> } }).PraderaSimulacion.hojaOjo(s, x), conThree(spec) as never, (oh ?? {}) as never),
    cerrar: async () => { await closeBrowser(b).catch(() => undefined); if (live.profile) await rmProfile(live.profile); },
  };
}
/** Valida una sola vez (abre y cierra el navegador). */
export async function validarSimulacion(spec: SpecSimulacion, o: { browser?: string; assetsDir?: string } = {}): Promise<ValidacionSimulacion> {
  const pre = SIM.prechequeo(spec.codigo);
  if (pre.length) return { ok: false, errores: pre, medidas: { ms: [], varianza: [], cambio: [], firmas: [], total: 0 } };
  const v = await abrirValidador(o);
  try { return await v.validar(spec); } finally { await v.cerrar(); }
}

// ---------------------------------------------------------------- el paso de modelo fuerte que escribe el código
const NIVEL_FUERTE = /-(sol|astra)$/i;
/** Peldaños fuertes de la escalera del Director (sol/astra); si la conexión no los tiene, el más alto que haya. */
export function nivelesFuertes(niveles: NivelDirector[]): NivelDirector[] {
  const f = niveles.filter(n => NIVEL_FUERTE.test(n.nombre));
  return f.length ? f : niveles.length ? [niveles[niveles.length - 1]] : [];
}
export interface PedidoSimulacion { /** Producción de la corrida (ver produccion/reparto.ts) e ids del reparto que actúan en la escena: el host los fija y valida. */ produccion?: ProduccionCaja; sujetosIds?: string[]; idea: string; rotulo?: string; estilo?: "2d" | "3d"; contexto?: string; dur?: number; aspecto?: string; paleta?: Record<string, string>; semilla?: number;
  /** Animador por escena: la acción del storyboard (qué se MUEVE) y lo que comparten todas las escenas del video (paleta y trazo). */ accion?: AccionEscena; escena?: number; zonas?: { texto: CajaZona; subtitulos: CajaZona }; trazo?: number; capa?: { tipo: CapaTexto; texto: string; valor?: string };
  /** Devolución medida (la hoja de contacto, «movimiento-real»): el animador corrige SU código anterior con este motivo. */ corregir?: string[]; previo?: string;
  /** Lo que el Director de cámara e iluminación pidió para la escena (la animación lo actúa: encuadre, movimiento, luz). */ camara?: string; luz?: string; interaccion?: string;
  /** Producción (2026-11-22): zona útil real (descontados solo subtítulo y texto) → regla de composición por tercios y sin piezas cortadas en el borde. */ util?: CajaZona;
  /** Técnica por elemento que decidió el Director de arte, ya en instrucciones (kit PK, 3D KayKit, imagen local con papel encima…). */ tecnica?: string;
  /** Código del animatic barato de esta escena: el bloqueo aprobado (posiciones, tiempos) que la versión final mejora. */ bloqueo?: string;
  /** La escena es el GANCHO (0-3 s): algo grande se mueve desde el primer cuadro. */ gancho?: boolean;
  /** Animatic barato: sin exigir cortes de plano ni composición fina (un borrador que se lea). */ borrador?: boolean;
  /** Técnica por elemento que eligió el Director de arte (collage, kit, 3d…): va en el pedido y elige las skills animacion-* que recibe el animador. */ tecnicas?: TecnicaEscena[];
  /** Estilo visual GLOBAL del video elegido por el Director de arte (hoy «limpio»: PK.estilo("limpio")); el animador lo recibe en cada escena. */ visual?: EstiloVisual; /** Escenas del video (el cartel «n/total»). */ totalEscenas?: number }
export interface TecnicaEscena { tecnica: string; elemento: string }
export interface ResultadoSimulacion { ok: boolean; codigo?: string; respaldo?: string; errores: string[]; llamadas: number; nivel?: string; rechazos: string[]; medidas?: MedidasSimulacion; /** r8: lo que la caja midió y NO rechaza (p. ej. dibujo bajo la franja del subtítulo, que el host recorta): va al log y a las notas de la escena. */ avisos?: string[];
  /** con `ok: false`, el MEJOR intento que EJECUTA (la caja lo corrió sin error; solo le faltó estilo): el de menos errores, a igualdad el último. Sus errores quedan como avisos para el juez. */ mejor?: MejorIntento;
  /** entregado como mejor intento: lo que no pasó (estilo), para el informe y el juez. */ estiloPendiente?: string[] }
export interface MejorIntento { codigo: string; errores: string[]; nivel: string; intento: number; medidas?: MedidasSimulacion }
const TAM: Record<string, [number, number]> = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080], "4:5": [1080, 1350] };

// ---------------------------------------------------------------- estilo visual global «limpio» (kit PK.limpio, skill animacion-estilo-limpio, técnica «estilo-limpio»)
export { ESTILOS_VISUALES, type EstiloVisual };
/** Color del zócalo de madera oscura del estilo limpio (PK.limpio.PAL.madera): la franja del subtítulo cuenta como libre si queda de ese color. */
export const LIMPIO_ZOCALO = "#472813";
/** El estilo visual que pide un guion (su estilo del catálogo se llama igual) o undefined. */
export function estiloVisualDe(g: Pick<Guion, "estilo">): EstiloVisual | undefined { return (ESTILOS_VISUALES as readonly string[]).includes(String(g.estilo)) ? g.estilo as EstiloVisual : undefined; }
/**
 * Zonas que la caja revisa y paleta de referencia (FUENTE ÚNICA para escribir y para el ojo). En «limpio» el layout es fijo: el cartel de capítulo lo dibuja
 * la escena (no hay capa de texto del motor) y el subtítulo va sobre el zócalo de madera, así que solo se revisa la franja del subtítulo contra la madera.
 */
export function zonasDeValidacion(p: Pick<PedidoSimulacion, "zonas" | "paleta" | "visual">): { zonaLibre?: CajaZona[]; paleta?: Record<string, string> } {
  if (!p.zonas) return p.paleta ? { paleta: p.paleta } : {};
  if (p.visual === "limpio") return { zonaLibre: [{ ...p.zonas.subtitulos, nombre: "del subtítulo (abajo, sobre el zócalo de madera)" }], paleta: { ...(p.paleta ?? {}), fondo: LIMPIO_ZOCALO } };
  // fuera de «limpio»: las dos franjas con SU nombre (texto de la escena o margen de la interfaz de la red: zonasLibresDe, regla de composición)
  return { zonaLibre: zonasLibresDe(p.zonas), ...(p.paleta ? { paleta: p.paleta } : {}) };
}
/** Instrucción del estilo limpio para el animador (va en cada pedido con visual = "limpio"). */
export function textoEstiloLimpio(p: Pick<PedidoSimulacion, "escena" | "capa" | "rotulo" | "dur" | "totalEscenas" | "produccion" | "sujetosIds">, total = p.totalEscenas): string {
  const titulo = (p.capa?.texto || p.rotulo || "").replace(/\*/g, ""), n = p.escena ?? 1;
  if (p.produccion) return textoProduccionLimpio(p, titulo);
  return [`ESTILO VISUAL «limpio» (lo eligió el Director de arte para TODO el video; skill animacion-estilo-limpio): diorama de cartulina en 3 franjas fijas, cámara frontal fija.`,
    `- Primera línea: var L = PK.estilo("limpio"); PK.cuadro(ctx, t, w, h, paleta); var F = L.escenario(L.ORDEN[${(n - 1) % 8}]); (fondo del capítulo ${n}, piso de madera y zócalo; F.suelo = y del piso donde todo se apoya). Última: L.acabado().`,
    `- Arriba: L.capitulo(${n}, ${total ?? "<total de escenas>"}, ${titulo ? JSON.stringify(titulo) : `"<2-4 palabras>"`}, { t0: 0.1 }) (el motor NO pone otro texto encima). Un contador L.contador(etiqueta, de, a, { t0, d }) que mide el progreso de la escena.`,
    "- UN objeto-metáfora grande y centrado en la franja de escena (sobre F.suelo) hecho con L.recorte (troquel crema, gradiente, sombra) y L.sombra; 1-2 monitos de cartulina (L.monito(id).en(x, F.suelo).tam(px)) como testigos, chicos (≈ 10-12 % del ancho).",
    "- Movimiento: entradas con L.entra (back.out(1.6)), piezas en dominó (PK.escalonar(i, n, { cada: 0.07 })), aplastar/estirar en impactos (L.aplaste), estrellitas de anticipación (L.estrellitas) antes de la acción, smear de 2 cuadros (L.smear) en el golpe, banderines con follow-through, y pose final quieta 0,3-0,5 s antes del corte (L.plano). Nada dentro del zócalo de madera: ahí va el subtítulo.",
  ].join("\n");
}
/** Validación estática previa a la caja: en una producción, el reparto por id (PK.reparto) y nada de personajes propios. */
export function revisionEstatica(p: Pick<PedidoSimulacion, "produccion" | "sujetosIds" | "estilo">, codigo: string): string[] {
  if (!p.produccion || p.estilo === "3d") return [];
  return revisarCodigoReparto(codigo, { sujetos: p.sujetosIds ?? [], reparto: p.produccion.reparto });
}
/** Estilo limpio dentro de una PRODUCCIÓN: lo que es igual en todo el video lo fija el host (el pedido solo lo describe; la caja y la validación lo imponen). */
function textoProduccionLimpio(p: Pick<PedidoSimulacion, "produccion" | "sujetosIds">, titulo: string): string {
  const R = p.produccion!.reparto, ids = (p.sujetosIds ?? []).filter(id => R[id]);
  return [`ESTILO VISUAL «limpio» de esta PRODUCCIÓN (lo fija el motor para TODO el video: no lo cambies).`,
    `- Primera línea: var L = PK.estilo("limpio"); PK.cuadro(ctx, t, w, h, paleta); var F = L.escenario(); (fondo de la dirección de arte, piso y zócalo; F.suelo = y del piso). Última: L.acabado().`,
    `- Arriba: L.capitulo(0, 0, ${titulo ? JSON.stringify(titulo) : `"<2-4 palabras>"`}, { t0: 0.1 }) — el número de capítulo lo pone el motor. Contador opcional: L.contador(etiqueta, de, a, { t0, d }) sin x/y (el motor lo ubica bajo el cartel, sin tapar a nadie). Carteles y contadores van siempre encima de todo.`,
    `- REPARTO (diseño y color fijos por la biblia; tú solo los colocas y los animas): ${ids.length ? ids.map(id => `«${R[id].nombre}» = ${llamadaReparto(id, R[id])}`).join(" · ") : "esta escena no tiene piezas del reparto"}. ${Object.values(R).some(m => m.tipo === "personaje") ? "Prohibido dibujar personajes propios (PK.personaje, L.monito, figuras con primitivas)." : "En esta producción NO hay personajes: todo el reparto son OBJETOS (sin cara, ojos, piernas ni brazos) que actúan como objetos (giran, se abren, se llenan, chocan, viajan) al ritmo de la frase. PROHIBIDO dibujar figuras humanas o con cara (PK.personaje, L.monito, PK.papel.persona, siluetas con cabeza)."} Nada de confeti decorativo: cada forma que dibujes representa algo que la voz nombra.`,
    ...(p.produccion!.banda ? [`- ÁREA ÚTIL EXACTA (lienzo lógico 1080 x 1920): ancho x 0–1080, alto y 0–${p.produccion!.banda}. Margen seguro ${MARGEN_SEGURO_PRODUCCION} px: personajes y texto dentro de x ${MARGEN_SEGURO_PRODUCCION}–${1080 - MARGEN_SEGURO_PRODUCCION}, y ${MARGEN_SEGURO_PRODUCCION}–${p.produccion!.banda! - MARGEN_SEGURO_PRODUCCION}. El piso (F.suelo = y ${p.produccion!.suelo ?? p.produccion!.banda! - 43}) es la BASE de la escena: todo se apoya ahí o más arriba. Desde y=${p.produccion!.banda} hacia abajo el motor pinta el zócalo del subtítulo y RECORTA lo tuyo: no dibujes nada ahí. Si dibujas fondo bajo esa línea no pasa nada (se recorta y queda anotado); se RECHAZA un personaje del reparto cortado por más de 15 % de su alto, un texto cortado o una cara/texto tapados.`] : ["- Todo apoyado en F.suelo; nada bajo el piso: la franja del subtítulo la pinta y la recorta el motor."]),
    "- Los cortes de plano también los hace el motor (acerca lo que ya existe): no agregues objetos para un corte.",
  ].join("\n");
}
/**
 * Escribe el código con el modelo fuerte y lo valida en la caja. Primer intento + `reintentos` (2) devolviendo el motivo; sube de peldaño fuerte en cada reintento
 * si hay más de uno. `validar` es la validación real (abrirValidador().validar) o una de prueba.
 */
export async function escribirSimulacion(p0: PedidoSimulacion, niveles: NivelDirector[], validar: (s: SpecSimulacion) => Promise<ValidacionSimulacion>, o: { reintentos?: number } = {}): Promise<ResultadoSimulacion> {
  const p = pedidoReal(p0);
  const reint = Math.max(0, Math.min(REINTENTOS_SIMULACION, o.reintentos ?? REINTENTOS_SIMULACION)), rechazos: string[] = [];
  // tripulación: con un animador fijo (modelo asignado) se reintenta con ÉL (primer intento + reintentos) y recién después van los peldaños fuertes de la escalera; sin fijo, igual que siempre
  const fijo = niveles.find(n => n.fijo), resto = nivelesFuertes(niveles.filter(n => !n.fijo));
  const fuertes = fijo ? [...Array<NivelDirector>(reint + 1).fill(fijo), ...resto.slice(0, 2)] : nivelesFuertes(niveles);
  if (!fuertes.length) return { ok: false, errores: ["No hay un modelo con que escribir la simulación."], llamadas: 0, rechazos };
  const [w, h] = TAM[p.aspecto ?? "9:16"] ?? TAM["9:16"], sistema = promptSistemaSimulacion(), zv = zonasDeValidacion(p);
  let errores: string[] = p.corregir?.length ? [...p.corregir] : [], previo = p.corregir?.length ? (p.previo ?? "") : "", respaldo: string | undefined, llamadas = 0, mejor: MejorIntento | undefined;
  for (let k = 0; k <= (fijo ? fuertes.length - 1 : reint); k++) {
    const nv = fuertes[Math.min(k, fuertes.length - 1)];
    if (nv.fijo && nv.agotado?.()) { rechazos.push(`simulacion/${nv.nombre} intento ${k + 1}: sin cupo, no se llama`); continue; }   // su conexión ya dijo «sin cupo» en esta corrida
    llamadas++;
    let txt = "";
    try { txt = await nv.ia(sistema, promptUsuarioSimulacion(p, errores, previo)); }
    catch (err) { errores = [`la llamada a la IA falló: ${(err as Error).message}`]; rechazos.push(`simulacion/${nv.nombre} intento ${k + 1}: ${errores[0]}`); continue; }
    const ex = extraerCodigo(txt); if (ex.respaldo) respaldo = ex.respaldo;
    // el prechequeo (APIs prohibidas, tamaño) es DURO: ese código no se corre. El reparto estático y «devolviste lo mismo» son de estilo: el código igual se prueba en la caja
    // para saber si EJECUTA (si ningún intento pasa entero, el mejor que ejecuta se monta con avisos en vez del respaldo).
    const duros = SIM.prechequeo(ex.codigo) as string[], estilo = revisionEstatica(p, ex.codigo);
    if (p.corregir?.length && p.previo?.trim() === ex.codigo.trim()) estilo.push("Devolviste el código observado sin cambiarlo. Aplica la edición solicitada.");
    const v: ValidacionSimulacion = duros.length ? { ok: false, errores: duros, medidas: { ms: [], varianza: [], cambio: [], firmas: [], total: 0 } } : await validar({ codigo: ex.codigo, estilo: p.estilo, semilla: p.semilla ?? 7, w, h, len: p.dur ?? 5, ...zv, ...(p.produccion ? { produccion: p.produccion } : {}) }).catch(err => ({ ok: false, errores: [`no pude probar el código: ${(err as Error).message}`], medidas: { ms: [], varianza: [], cambio: [], firmas: [], total: 0 } }));
    const todos = [...estilo, ...v.errores];
    if (v.ok && !estilo.length) return { ok: true, codigo: ex.codigo, ...(respaldo ? { respaldo } : {}), errores: [], llamadas, nivel: nv.nombre, rechazos, medidas: v.medidas, ...(v.medidas.avisos?.length ? { avisos: v.medidas.avisos } : {}) };
    // (el autor 2026-11-29: «si sale mal, el juez dice qué salió mal y lo manda a quien tiene que arreglarlo»): el host NO rechaza por estilo. Si el código EJECUTA,
    // se entrega YA con lo observado como indicación (va al informe y al juez, que lo enruta al animador); solo se reintenta lo que no ejecuta.
    if (!duros.length && v.medidas.ejecuta === true && ex.codigo.trim()) return aceptarMejorIntento({ ok: false, errores: todos, llamadas, rechazos, ...(respaldo ? { respaldo } : {}), mejor: { codigo: ex.codigo, errores: todos, nivel: nv.nombre, intento: k + 1, medidas: v.medidas } });
    if (!duros.length && v.medidas.ejecuta === true && ex.codigo.trim() && (!mejor || todos.length <= mejor.errores.length)) mejor = { codigo: ex.codigo, errores: todos, nivel: nv.nombre, intento: k + 1, medidas: v.medidas };
    errores = todos; previo = ex.codigo; rechazos.push(`simulacion/${nv.nombre} intento ${k + 1}: ${todos.join(" | ").slice(0, 400)}`);
  }
  return { ok: false, ...(respaldo ? { respaldo } : {}), errores, llamadas, rechazos, ...(mejor ? { mejor } : {}) };
}

// ---------------------------------------------------------------- respaldo y ensamblado en el plan del Director
const ESPANOL = /[áéíóúñ¿¡]|\b(el|la|los|las|una?|del|para|con|que)\b/i;
/**
 * Escena de respaldo de una simulación que no se pudo escribir: imagen local (si hay generación, cupo y un prompt en inglés) o un «bloque» con el rótulo.
 * Devuelve la escena (conserva voz, cámara, transición y golpes) y, si es imagen, el pedido de imagen.
 */
export function respaldoSimulacion(e: Record<string, unknown>, n: number, o: { imagenesLocales?: boolean; respaldo?: string; cupoImagenes?: number } = {}): { escena: Record<string, unknown>; imagen?: PlanImagen; tipo: "imagen" | "bloque" } {
  const d = (e.datos ?? {}) as Record<string, unknown>, texto = rotuloEntero(String(d.rotulo || d.idea || "Así funciona"), 88, "Así funciona"), base = { ...e };
  const pr = String(o.respaldo ?? "").replace(/\s+/g, " ").trim();
  if (o.imagenesLocales === true && (o.cupoImagenes ?? 1) > 0 && pr.length >= 40 && !ESPANOL.test(pr)) {
    return { tipo: "imagen", escena: { ...base, formato: "imagen-fondo", datos: { texto, imagen: placeholderImagen(n) }, camara: e.camara ?? "acercar" }, imagen: { escena: n, prompt: pr } };
  }
  return { tipo: "bloque", escena: { ...base, formato: "bloque", datos: { texto } } };
}
/** Cuántas escenas simulacion trae un guion. */
export const simulacionesDe = (g: Pick<Guion, "escenas">): number => g.escenas.filter(e => e.formato === "simulacion").length;
/**
 * Completa las escenas «simulacion» del plan: pide el código a `escribir` (cacheado por idea) y, si no valida tras los reintentos, la cambia por su respaldo.
 * Muta el plan; devuelve los avisos. Una simulación de más (MAX_SIMULACIONES) también cae a su respaldo.
 */
export async function completarSimulaciones(plan: PlanDireccion, escribir: (p: PedidoSimulacion) => Promise<ResultadoSimulacion>, o: { imagenesLocales?: boolean; maxImagenes?: number; contexto?: string; cat?: Catalogo; cache?: Map<string, ResultadoSimulacion> } = {}): Promise<string[]> {
  const av: string[] = [], cache = o.cache ?? new Map<string, ResultadoSimulacion>(), cat = o.cat ?? catalogo();
  let vistas = 0;
  for (let i = 0; i < plan.guion.escenas.length; i++) {
    const e = plan.guion.escenas[i] as unknown as Record<string, unknown>;
    if (e.formato !== "simulacion") continue;
    const d = (e.datos ?? {}) as Record<string, unknown>;
    vistas++;
    let r: ResultadoSimulacion | undefined;
    if (vistas > MAX_SIMULACIONES) r = { ok: false, errores: [`solo va ${MAX_SIMULACIONES} simulación por video`], llamadas: 0, rechazos: [] };
    else if (typeof d.codigo === "string" && d.codigo.trim()) continue;       // ya trae código (p. ej. una plantilla): se valida en el render
    else {
      const clave = `${String(d.estilo ?? "2d")}|${String(d.idea ?? "")}`;
      r = cache.get(clave);
      if (!r) { r = await escribir({ idea: String(d.idea ?? ""), ...(d.rotulo ? { rotulo: String(d.rotulo) } : {}), estilo: d.estilo === "3d" ? "3d" : "2d", ...(o.contexto ? { contexto: o.contexto } : {}), dur: Number(e.dur) || 5, aspecto: String(plan.guion.aspecto ?? "9:16") }); cache.set(clave, r); }
    }
    if (r.ok && r.codigo) { e.datos = { ...d, codigo: r.codigo }; av.push(`Simulación de la escena ${i + 1}: código escrito por ${r.nivel ?? "el modelo"} y validado en la caja (${r.llamadas} llamada(s)${r.medidas ? `, ${Math.max(0, ...r.medidas.ms)} ms por cuadro` : ""}).`); continue; }
    const usadas = plan.imagenes.length, rs = respaldoSimulacion(e, i + 1, { imagenesLocales: o.imagenesLocales, respaldo: r.respaldo, cupoImagenes: (o.maxImagenes ?? 3) - usadas });
    const prueba = validarGuion({ ...plan.guion, escenas: plan.guion.escenas.map((x, j) => (j === i ? rs.escena : x)) }, cat);
    const fin = prueba.ok ? rs : respaldoSimulacion(e, i + 1, {});
    plan.guion.escenas[i] = (prueba.ok ? prueba.guion!.escenas[i] : fin.escena) as never;
    if (fin.imagen) plan.imagenes.push(fin.imagen);
    av.push(`La simulación de la escena ${i + 1} no pasó la validación (${r.errores.join(" ").slice(0, 200)}): cayó a ${fin.tipo === "imagen" ? "una imagen local" : "un bloque con el rótulo"}.`);
  }
  return av;
}

// ---------------------------------------------------------------- ANIMADOR POR ESCENA (2026-11-21)
/**
 * Queja: «salen casi todos iguales, fondo corredizo, sin dinamismo»: casi todo eran tarjetas de texto y el «movimiento» era la cámara deslizando la tarjeta.
 * Ahora el Director de arte entrega un STORYBOARD DE ACCIÓN (`accion` por escena: qué se MUEVE) y el animador (rol «animacion» de la tripulación) escribe,
 * EN PARALELO (tope ANIMADOR_CONCURRENCIA), el código de una escena «simulacion» por cada escena con acción. El texto de la escena (titular, dato o rótulo)
 * queda como CAPA encima, en una franja libre que el animador respeta (la prueba de la caja la mide). Misma paleta y mismo trazo para todas las escenas.
 * Si una animación no valida tras sus reintentos, ESA escena queda con su formato de texto (el video nunca se rompe).
 */
export type CapaTexto = "rotulo" | "titular" | "dato";
export interface AccionEscena { sujeto: string; que_hace: string; momento_clave: string; estilo: "2d" | "3d" }
export const ANIMADOR_CONCURRENCIA = 4;
/** Grosor de trazo común (unidades lógicas del lado corto 1080) para todas las escenas animadas de un video. */
export const TRAZO_ANIMACION = 8;
/** Formatos que el animador no reemplaza: el cierre (cta), los que ya dibujan su propio cuadro y la historia con personajes. */
export const FORMATOS_NO_ANIMABLES = ["cta", "simulacion", "capa3d", "historia", "avatar"] as const;
/** Un «sujeto» que no actúa: el texto, la cámara o el fondo no son el sujeto de una escena animada. */
export const SUJETO_GENERICO = /^(?:(?:el|la|los|las|un|una|unos|unas)\s+)?(?:texto|titular(?:es)?|t[íi]tulos?|palabras?|letras?|frases?|cifras?|n[úu]meros?|datos?|tarjetas?|fondos?|c[áa]maras?|pantallas?|r[óo]tulos?|gr[áa]ficos?|tipograf[íi]a|logos?|nada|ninguno)$/i;
const txt = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const nPal = (t: string): number => t.split(/\s+/).filter(Boolean).length;
/** Valida la `accion` de una escena del storyboard; agrega los errores en `er` y devuelve la acción limpia (o undefined si no sirve). */
export function validarAccion(raw: unknown, ruta: string, er: string[]): AccionEscena | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) { er.push(`${ruta}: «accion» debe ser {sujeto, que_hace, momento_clave, estilo:"2d"|"3d"}.`); return undefined; }
  const o = raw as Record<string, unknown>, sujeto = txt(o.sujeto), que = txt(o.que_hace ?? o.queHace), mom = txt(o.momento_clave ?? o.momentoClave), est = txt(o.estilo) || "2d";
  const antes = er.length;
  if (sujeto.length < 3 || SUJETO_GENERICO.test(sujeto)) er.push(`${ruta}: «accion.sujeto» debe ser algo CONCRETO que actúa (un objeto, personaje, máquina, diagrama que se arma, partículas, un mundo), no «${sujeto || "(vacío)"}»: el texto, la cámara y el fondo no son el sujeto.`);
  if (nPal(que) < 3) er.push(`${ruta}: «accion.que_hace» debe decir con 3 palabras o más qué hace el sujeto (un verbo de movimiento: cae, se arma, choca, crece…).`);
  if (nPal(mom) < 3) er.push(`${ruta}: «accion.momento_clave» debe decir con 3 palabras o más el instante que el público tiene que ver (el cambio).`);
  if (est !== "2d" && est !== "3d") er.push(`${ruta}: «accion.estilo» es "2d" o "3d" (llegó «${est}»).`);
  return er.length > antes ? undefined : { sujeto: sujeto.slice(0, 120), que_hace: que.slice(0, 220), momento_clave: mom.slice(0, 220), estilo: est as "2d" | "3d" };
}
/** Cuántas escenas con acción exige el storyboard: ≥ 60 % de las escenas, sin contar el cierre (cta): 3 de 5, 3 de 4 con cta, 4 de 6 con cta (el resto reparte otros recursos: la hoja exige variedad y TODA escena animada cuenta como «simulacion»). */
export const accionesRequeridas = (n: number, ctas: number): number => Math.max(0, Math.min(Math.ceil(n * 0.6), n - ctas));
/** Idea (frase) de una acción: lo que lee el animador como «IDEA». */
export const ideaDeAccion = (a: AccionEscena): string => `${a.sujeto}: ${a.que_hace}. Momento clave: ${a.momento_clave}.`.slice(0, 220);

/** El texto de una escena de texto, como capa encima de su animación: titular (frase/texto/título), dato (cifra + etiqueta) o rótulo. */
export function capaDeTexto(formato: string, datos: Record<string, unknown>): { capa: CapaTexto; rotulo: string; valor?: string } {
  const d = datos ?? {}, s = (k: string) => txt(d[k]);
  const valor = typeof d.valor === "number" ? String(d.valor) : s("valor") || s("cifra") || s("numero");
  if (valor && /\d/.test(valor)) {
    const pre = s("prefijo"), suf = typeof d.sufijo === "string" ? String(d.sufijo) : s("unidad") ? ` ${s("unidad")}` : "";
    return { capa: "dato", valor: `${pre}${valor}${suf}`.replace(/\s+/g, " ").trim().slice(0, 18), rotulo: rotuloEntero(s("etiqueta") || s("titular") || s("texto") || s("titulo") || s("frase") || "", 60, "") };
  }
  const titular = s("frase") || s("titular") || s("texto") || s("titulo") || s("pregunta");
  if (titular) return { capa: nPal(titular) <= 7 ? "titular" : "rotulo", rotulo: corta(titular, 60) };
  const zonas = Array.isArray(d.zonas) ? (d.zonas as Array<Record<string, unknown>>).map(z => txt(z.texto)).filter(Boolean) : [];
  const items = Array.isArray(d.items) ? (d.items as unknown[]).map(x => txt(typeof x === "string" ? x : (x as Record<string, unknown>)?.texto)).filter(Boolean) : [];
  const resto = zonas[0] || items[0] || s("etiqueta") || s("sub");
  return { capa: "rotulo", rotulo: corta(resto || formato, 60) };
}
/** Corta en la última palabra entera que cabe en `max` (conserva los *asteriscos* de la palabra resaltada: la capa la pinta como sticker). */
const corta = (t: string, max: number): string => {
  if (t.length <= max) return t;
  const c = t.slice(0, max + 1).replace(/\s+\S*$/, "") || t.slice(0, max);
  return (c.match(/\*/g) ?? []).length % 2 ? c.replace(/\*(?=[^*]*$)/, "") : c;       // un *resaltado* que quedó abierto pierde su asterisco
};
/** Paleta EFECTIVA del video (la del estilo y, encima, la de la dirección): la misma para todas las escenas animadas. */
export function paletaDeGuion(g: Pick<Guion, "estilo" | "direccion">, cat: Catalogo): Record<string, string> {
  const base = cat.estilos[g.estilo]?.paleta ?? {}, dir = ((g.direccion as { paleta?: Record<string, unknown> } | undefined)?.paleta ?? {}) as Record<string, unknown>, out: Record<string, string> = {};
  for (const k of ["fondo", "texto", "acento", "acento2", "tenue", "tarjeta"]) { const v = typeof dir[k] === "string" ? String(dir[k]) : base[k]; if (v) out[k] = v; }
  return out;
}
/** Zonas libres (texto arriba, subtítulo abajo) en unidades lógicas, con las MISMAS zonas seguras de la página (media/video/zonas.json). */
export function zonasDeAspecto(aspecto = "9:16", red = "generico"): { W: number; H: number; texto: CajaZona; subtitulos: CajaZona } {
  const L = lienzoDe(aspecto, red), z = SIM.zonasLibres(L);
  return { W: L.W, H: L.H, texto: z.texto, subtitulos: z.subtitulos };
}
function lienzoDe(aspecto: string, red: string): { W: number; H: number; seguro: CajaZona } {
  const Z = ZONAS as unknown as { tamanos: Record<string, [number, number]>; perfiles: Record<string, { top: number; bottom: number; left: number; right: number }>; porAspecto: Record<string, Record<string, string>> };
  const [W, H] = Z.tamanos[aspecto] ?? Z.tamanos["9:16"], map = Z.porAspecto[aspecto] ?? Z.porAspecto["9:16"], m = Z.perfiles[map[red] ?? map["*"] ?? map.generico];
  return { W, H, seguro: { x: m.left, y: m.top, w: W - m.left - m.right, h: H - m.top - m.bottom } };
}
/**
 * ZONA ÚTIL REAL de una escena animada de la producción (2026-11-22, primera producción: el animador dibujaba todo en la banda del medio y dejaba la mitad
 * de abajo vacía porque se le reservaban las zonas libres genéricas, 17 % arriba y 20 % abajo, aunque la escena no tenía texto). Se descuenta SOLO lo que
 * de verdad tapa: la franja donde el montaje dibuja el subtítulo (misma fórmula que captions() de escenas/guion.html: centro en seguro.y + seguro.h − 95,
 * caja de hasta ~206 px) y, arriba, la capa de texto si la escena la lleva o, si no, solo el margen que tapa la interfaz de la red. `util` es lo que queda
 * entre ambas: ahí va el sujeto y lo importante; lo decorativo (suelo, mesa, cielo) puede llenar el cuadro completo, también bajo el subtítulo.
 */
export function zonaUtilDeAspecto(aspecto = "9:16", red = "generico", o: { conTexto?: boolean } = {}): { W: number; H: number; texto: CajaZona; subtitulos: CajaZona; util: CajaZona } {
  const L = lienzoDe(aspecto, red), sg = L.seguro, cy = sg.y + sg.h - 95;
  const subtitulos: CajaZona = { x: sg.x, y: Math.round(cy - 115), w: sg.w, h: 230, nombre: "del subtítulo (abajo)" };
  const texto: CajaZona = o.conTexto ? { ...SIM.zonasLibres(L).texto, nombre: "del texto (arriba)" } : { x: sg.x, y: 0, w: sg.w, h: Math.max(40, sg.y - 12), nombre: "del margen de arriba (lo tapa la interfaz de la red)" };
  const top = texto.y + texto.h;
  return { W: L.W, H: L.H, texto, subtitulos, util: { x: sg.x, y: top, w: sg.w, h: subtitulos.y - top, nombre: "útil" } };
}

/** Las franjas libres con su nombre (el texto puede ser la capa de la escena o solo el margen de la interfaz de la red). */
export const zonasLibresDe = (z: { texto: CajaZona; subtitulos: CajaZona }): CajaZona[] => [{ ...z.texto, nombre: z.texto.nombre ?? "del texto (arriba)" }, { ...z.subtitulos, nombre: z.subtitulos.nombre ?? "del subtítulo (abajo)" }];

// ---------------------------------------------------------------- regla medida «composicion» (2026-11-22)
/**
 * Umbrales de «composicion» (escenas animadas por código). Se mide sobre una grilla de celdas de 20 px lógicos, cuadro a cuadro cada `dt` s:
 *  - tercios: reparto del dibujo (celdas distintas del fondo) en los tercios verticales; falla si un tercio tiene más de `tercioMax` y otro queda bajo `tercioVacio`.
 *  - borde: una pieza cortada contra el borde = entre `bordeMin` y `bordeSangre` de las celdas de ese borde con dibujo (más = fondo a sangre, legítimo),
 *    en al menos `bordePersistencia` de los cuadros (entrar o salir de cuadro de paso no cuenta). No se miran las filas de las franjas de texto/subtítulo.
 *  - cortes de plano: salto de cuadro (cambio ≥ `corteMin` de las celdas en un paso y ≥ `corteVeces` × la mediana de la escena), separados ≥ `corteSeparacion` s.
 *  - gancho: en la escena 1, fracción de instantes con cambio ≥ `movMin` en 0,2 s durante los primeros `ganchoSeg` s, mínimo `ganchoMin`.
 */
export const COMPOSICION = { celda: 20, dt: 0.1, tercioMax: 0.6, tercioVacio: 0.1, bordeMin: 0.04, bordeSangre: 0.6, bordePersistencia: 0.4, corteMin: 0.2, corteVeces: 3, corteSeparacion: 0.6, movMin: 0.02, ganchoMin: 0.6, ganchoSeg: 2.8, plano: 2.5 } as const;
/** Un cuadro medido: máscara de dibujo ('1' = celda distinta del fondo) y luminancia (0-255) por celda, fila por fila. */
export interface CuadroComposicion { t: number; mascara: string; lum: number[] }
export interface MedidaComposicion {
  cols: number; rows: number; muestras: number;
  /** Fracción media del dibujo en cada tercio vertical (arriba, medio, abajo). */ tercios: [number, number, number];
  /** Bordes con una pieza cortada de forma persistente (fracción de cuadros en que se ve cortada). */ cortados: Array<{ borde: "arriba" | "abajo" | "izquierda" | "derecha"; cuadros: number }>;
  /** Segundos (desde el inicio de la escena) donde la cámara cambia de plano: salto de encuadre medido. */ cortes: number[];
  /** Fracción de instantes con cambio ≥ movMin en 0,2 s (toda la escena). */ movimiento: number;
  /** Lo mismo en los primeros `ganchoSeg` s. */ movimientoInicio: number;
}
const enZona = (x: number, y: number, zs: CajaZona[]) => zs.some(z => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h);
const mediana = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
/** Cambio entre dos cuadros: fracción de celdas donde cambia la máscara o la luminancia más de 24. */
export function cambioCuadros(a: CuadroComposicion, b: CuadroComposicion): number {
  const n = Math.min(a.lum.length, b.lum.length); let c = 0;
  for (let i = 0; i < n; i++) if (a.mascara[i] !== b.mascara[i] || Math.abs(a.lum[i] - b.lum[i]) > 24) c++;
  return n ? c / n : 0;
}
/** Medida pura (sin navegador) de una secuencia de cuadros equiespaciados `dt`. `excluir`: franjas (unidades lógicas) que no cuentan (texto y subtítulo). */
export function medirComposicion(cuadros: CuadroComposicion[], o: { cols: number; rows: number; w: number; h: number; dt?: number; excluir?: CajaZona[]; /** Alto de la franja de ESCENA (producción: hasta la franja del subtítulo): los tercios se miden dentro de ella. */ alto?: number }): MedidaComposicion {
  const { cols, rows } = o, dt = o.dt ?? COMPOSICION.dt, cw = o.w / cols, ch = o.h / rows, ex = o.excluir ?? [], altoT = Math.max(ch, Math.min(o.h, o.alto ?? o.h));
  const libre = (cx: number, cy: number) => !enZona((cx + 0.5) * cw, (cy + 0.5) * ch, ex);
  const ter = [0, 0, 0]; let tot = 0;
  const marcas = { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };
  for (const c of cuadros) {
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) if (c.mascara[cy * cols + cx] === "1" && libre(cx, cy) && (cy + 0.5) * ch < altoT) { ter[Math.min(2, Math.floor(((cy + 0.5) * ch * 3) / altoT))]++; tot++; }
    // franjas a sangre (suelo, cielo, pared que cruza el cuadro de lado a lado o de arriba abajo): sus celdas de borde no son piezas cortadas
    const on = (x: number, y: number) => c.mascara[y * cols + x] === "1";
    const filaLlena = Array.from({ length: rows }, (_, y) => { let n = 0; for (let x = 0; x < cols; x++) if (on(x, y)) n++; return n >= cols * 0.9; });
    const colLlena = Array.from({ length: cols }, (_, x) => { let n = 0; for (let y = 0; y < rows; y++) if (on(x, y)) n++; return n >= rows * 0.9; });
    const borde = (celdas: Array<[number, number]>) => { const vale = celdas.filter(([x, y]) => libre(x, y) && !filaLlena[y] && !colLlena[x]); if (vale.length < 3) return false; const f = vale.filter(([x, y]) => c.mascara[y * cols + x] === "1").length / vale.length; return f >= COMPOSICION.bordeMin && f < COMPOSICION.bordeSangre; };
    if (borde(Array.from({ length: cols }, (_, x) => [x, 0]))) marcas.arriba++;
    if (borde(Array.from({ length: cols }, (_, x) => [x, rows - 1]))) marcas.abajo++;
    if (borde(Array.from({ length: rows }, (_, y) => [0, y]))) marcas.izquierda++;
    if (borde(Array.from({ length: rows }, (_, y) => [cols - 1, y]))) marcas.derecha++;
  }
  const n = Math.max(1, cuadros.length);
  const cortados = (Object.keys(marcas) as Array<keyof typeof marcas>).filter(k => marcas[k] / n >= COMPOSICION.bordePersistencia).map(k => ({ borde: k, cuadros: r3(marcas[k] / n) }));
  const pasos = cuadros.slice(1).map((c, i) => cambioCuadros(cuadros[i], c)), med = mediana(pasos), cortes: number[] = [];
  pasos.forEach((x, i) => { const t = r3(cuadros[i + 1].t); if (x >= COMPOSICION.corteMin && x >= COMPOSICION.corteVeces * Math.max(med, 0.01) && (!cortes.length || t - cortes[cortes.length - 1] >= COMPOSICION.corteSeparacion)) cortes.push(t); });
  // movimiento a escala de 0,2 s (lo que mide la hoja): cuadro i contra el i + k
  const k = Math.max(1, Math.round(0.2 / dt)), mov = cuadros.slice(0, -k).map((c, i) => ({ t: c.t, x: cambioCuadros(c, cuadros[i + k]) }));
  const frac = (xs: Array<{ x: number }>) => (xs.length ? r3(xs.filter(m => m.x >= COMPOSICION.movMin).length / xs.length) : 0);
  return { cols, rows, muestras: cuadros.length, tercios: ter.map(x => (tot ? r3(x / tot) : 0)) as [number, number, number], cortados, cortes, movimiento: frac(mov), movimientoInicio: frac(mov.filter(m => m.t < COMPOSICION.ganchoSeg)) };
}
/** Veredicto de «composicion» de UNA escena (y, si es el gancho, su movimiento inicial). */
export function reglaComposicion(m: MedidaComposicion, o: { gancho?: boolean } = {}): { ok: boolean; fallas: string[]; detalle: string } {
  const f: string[] = [], [a, b, c] = m.tercios, nom = ["arriba", "al medio", "abajo"], max = Math.max(a, b, c), im = m.tercios.indexOf(max);
  const vacio = m.tercios.map((x, i) => (i !== im && x < COMPOSICION.tercioVacio ? nom[i] : "")).filter(Boolean);
  if (max > COMPOSICION.tercioMax && vacio.length) f.push(`el ${Math.round(max * 100)} % del dibujo está ${nom[im]} y el tercio de ${vacio.join(" y el de ")} queda vacío: reparte (suelo, mesa, objetos secundarios abajo; cielo, luz o lo que cae arriba)`);
  for (const x of m.cortados) f.push(`una pieza queda cortada contra el borde de ${x.borde} en el ${Math.round(x.cuadros * 100)} % de los cuadros: métela entera con margen (o que entre y salga de cuadro en movimiento)`);
  if (o.gancho && m.movimientoInicio < COMPOSICION.ganchoMin) f.push(`el gancho casi no se mueve: en los primeros ${COMPOSICION.ganchoSeg} s solo ${Math.round(m.movimientoInicio * 100)} % de los instantes cambian (mínimo ${Math.round(COMPOSICION.ganchoMin * 100)} %): que algo grande se mueva desde el primer cuadro`);
  const base = `tercios ${m.tercios.map(x => `${Math.round(x * 100)} %`).join(" / ")} · bordes cortados ${m.cortados.length ? m.cortados.map(x => x.borde).join(", ") : "ninguno"} · ${m.cortes.length} corte(s) de plano${m.cortes.length ? ` en ${m.cortes.join(", ")} s` : ""}${o.gancho ? ` · movimiento del gancho ${Math.round(m.movimientoInicio * 100)} %` : ""}`;
  return { ok: !f.length, fallas: f, detalle: f.length ? `${base}. FALLA: ${f.join("; ")}` : base };
}
/** Bloque del prompt del animador con la zona útil real, la regla de composición, los cortes de plano internos y el gancho. */
export function textoComposicion(util: CajaZona, zonas: { texto: CajaZona; subtitulos: CajaZona }, o: { gancho?: boolean; borrador?: boolean; dur: number; h: number; /** Producción: el host corta de plano (encuadre de lo que ya existe). */ cortesHost?: boolean; /** Producción: y donde empieza la franja que el host pinta y recorta, y el piso (F.suelo). */ banda?: number; suelo?: number }): string {
  const z = (c: CajaZona) => `x ${Math.round(c.x)}–${Math.round(c.x + c.w)}, y ${Math.round(c.y)}–${Math.round(c.y + c.h)}`, t3 = Math.round(o.h / 3), planos = Math.max(1, Math.round(o.dur / COMPOSICION.plano));
  const L = [
    `COMPOSICIÓN (regla medida «composicion»: la miden tu ojo y la hoja final). Llenas el cuadro COMPLETO, no una banda. ZONA ÚTIL para el sujeto y todo lo importante: ${z(util)} (solo se descuentan el subtítulo y ${zonas.texto.nombre?.startsWith("del texto") ? "el texto de la escena" : "el margen que tapa la interfaz de la red"}). Franjas que NO ocupas (a lo más 30 %): ${zonas.texto.nombre ?? "texto"} ${z(zonas.texto)} · subtítulo ${z(zonas.subtitulos)}.`,
    `- Tercios del cuadro (y 0–${t3}, ${t3}–${2 * t3}, ${2 * t3}–${o.h}): ninguno con más del ${Math.round(COMPOSICION.tercioMax * 100)} % del dibujo mientras otro queda vacío. ${o.banda ? `Desde y=${o.banda} hacia abajo NO hay escena: el motor pinta ahí el zócalo del subtítulo y recorta lo tuyo` : "Abajo del subtítulo va lo decorativo a sangre (suelo, mesa, piso, sombras)"}; el sujeto GRANDE (≥ 40 % del alto útil) y centrado en la zona útil, no pegado arriba.`,
    "- Nada CORTADO contra el borde: cada pieza entera dentro del cuadro con ≥ 60 px de margen, salvo lo que entra o sale de cuadro en movimiento o un fondo a sangre que cubra el borde entero.",
    "- Comprueba ese margen después de aplicar la cámara en cada plano. Si un acercamiento corta el sujeto o el texto, reduce el zoom y ajusta el centro. Dibuja los rótulos en coordenadas del cuadro para que la cámara no los desplace.",
  ];
  if (o.gancho) L.push(`- ES EL GANCHO: algo GRANDE se mueve desde el primer cuadro y en ≥ ${Math.round(COMPOSICION.ganchoMin * 100)} % de los instantes de los primeros ${COMPOSICION.ganchoSeg} s (nada de entrar lento ni pausa inicial).`);
  if (o.borrador) L.push("- BORRADOR (animatic): un solo intento; vale que se LEA la acción y el bloqueo (quién, dónde, qué hace) con formas simples. Sin acabado fino.");
  else if (o.cortesHost) L.push("- CORTES DE PLANO: los hace el MOTOR cada ~2,5 s acercando el encuadre a lo que ya está en escena. Tú no cortes ni hagas aparecer objetos nuevos para marcar un corte: la acción continua y los mismos elementos de principio a fin.");
  else L.push(o.dur > 3.2 ? `- CORTES DE PLANO DENTRO DE TU CÓDIGO: tu cámara cambia de plano cada 2–3 s (unos ${planos} planos en ${o.dur} s; p. ej. var plano = t < ${COMPOSICION.plano} ? 0 : t < ${COMPOSICION.plano * 2} ? 1 : 2): corte SECO de encuadre (otro zoom, otro centro u otro ángulo con PK.camara o ctx.translate/scale) sobre la acción continua. La hoja mide cada salto de encuadre como un golpe; sin cortes, la escena es una toma de ${o.dur} s y falla «golpes».` : "- Escena corta: un solo plano basta (sin cortes internos).");
  if (!o.borrador) L.push("- Anima la acción del sujeto dentro de cada plano. Alterna una vista de contexto con un detalle o un cambio de foco que revele un dato. Las pausas de voz pueden conservar movimiento en imagen.");
  return L.join("\n");
}
/** La cámara (encuadre + movimiento del Director de cámara) y la luz (dirección del video) de una escena, para que la animación las actúe. */
function camaraLuz(e: { camara?: string; encuadre?: string }, g: Pick<Guion, "direccion">): { camara?: string; luz?: string } {
  const cam = [e.encuadre && e.encuadre !== "general" ? `encuadre ${e.encuadre}` : "", e.camara && e.camara !== "ninguna" ? `movimiento ${e.camara}` : ""].filter(Boolean).join(", ");
  const l = (g.direccion as { luz?: Record<string, unknown> } | undefined)?.luz, luz = l ? Object.entries(l).filter(([, v]) => v !== undefined && v !== "ninguno").map(([k, v]) => `${k} ${String(v)}`).join(", ") : "";
  return { ...(cam ? { camara: cam } : {}), ...(luz ? { luz } : {}) };
}
/** Corre `fn` sobre cada elemento con a lo más `tope` a la vez; respeta el orden de los resultados. */
export async function mapaConTope<T, R>(items: T[], tope: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length); let sig = 0;
  const obrero = async (): Promise<void> => { while (sig < items.length) { const i = sig++; out[i] = await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(tope, items.length)) }, obrero));
  return out;
}
export interface ResultadoAnimar { avisos: string[]; animadas: number[]; cayeron: number[]; llamadas: number; rechazos: string[]; /** Máximo de pedidos en vuelo a la vez (para probar el tope). */ simultaneas: number }
/**
 * Anima en paralelo las escenas con `accion` (índice = escena del plan): una llamada al animador por escena, a lo más `concurrencia` a la vez; cada escena que
 * valida pasa a «simulacion» con su texto como capa (sin sub-planos ni cámara: la animación se mueve sola); la que no valida queda como estaba. Muta el plan.
 * `cache` (por acción) evita reescribir una escena que no cambió entre vueltas del Director.
 */
export async function animarEscenas(plan: PlanDireccion, acciones: Array<AccionEscena | undefined>, escribir: (p: PedidoSimulacion) => Promise<ResultadoSimulacion>, o: { cat?: Catalogo; contexto?: string; concurrencia?: number; cache?: Map<string, ResultadoSimulacion>; /** Escenas (índice 0) que la hoja devolvió al animador, con el motivo medido: se reescriben aunque estén en caché. */ corregir?: Map<number, string[]> } = {}): Promise<ResultadoAnimar> {
  const cat = o.cat ?? catalogo(), cache = o.cache ?? new Map<string, ResultadoSimulacion>(), g = plan.guion, tope = Math.max(1, o.concurrencia ?? ANIMADOR_CONCURRENCIA);
  const res: ResultadoAnimar = { avisos: [], animadas: [], cayeron: [], llamadas: 0, rechazos: [], simultaneas: 0 };
  const yaSim = g.escenas.filter(e => e.formato === "simulacion").length;
  const tareas = g.escenas.map((e, i) => ({ e, i, a: acciones[i] })).filter(x => x.a && !(FORMATOS_NO_ANIMABLES as readonly string[]).includes(x.e.formato)).slice(0, Math.max(0, MAX_ESCENAS_ANIMADAS - yaSim));
  if (!tareas.length) return res;
  const paleta = paletaDeGuion(g, cat), zonas = zonasDeAspecto(String(g.aspecto ?? "9:16"), String(g.red ?? "generico")), trazo = TRAZO_ANIMACION, visual = estiloVisualDe(g);
  let vuelo = 0;
  const hechos = await mapaConTope(tareas, tope, async ({ e, i, a }) => {
    const capa = capaDeTexto(e.formato, e.datos ?? {}), idea = ideaDeAccion(a!);
    const clave = JSON.stringify([a, capa, paleta, e.dur ?? "auto", g.aspecto ?? "9:16", visual ?? ""]);
    const motivo = o.corregir?.get(i), antes = cache.get(clave);
    let r = motivo?.length ? undefined : antes;
    if (!r) {
      vuelo++; res.simultaneas = Math.max(res.simultaneas, vuelo);
      try { r = await escribir({ idea, estilo: a!.estilo, ...(o.contexto ? { contexto: o.contexto } : {}), dur: Number(e.dur) || 5, aspecto: String(g.aspecto ?? "9:16"), paleta, accion: a, escena: i + 1, zonas: { texto: zonas.texto, subtitulos: zonas.subtitulos }, trazo, capa: { tipo: capa.capa, texto: capa.rotulo, ...(capa.valor ? { valor: capa.valor } : {}) }, ...camaraLuz(e, g), ...(visual ? { visual, totalEscenas: g.escenas.length } : {}), ...(motivo?.length ? { corregir: motivo, ...(antes?.codigo ? { previo: antes.codigo } : {}) } : {}) }); }
      catch (err) { r = { ok: false, errores: [`el animador falló: ${(err as Error).message}`], llamadas: 0, rechazos: [] }; }
      finally { vuelo--; }
      cache.set(clave, r);
    }
    return { e, i, a: a!, capa, idea, r };
  });
  for (const h of hechos) {
    res.llamadas += h.r.llamadas; res.rechazos.push(...h.r.rechazos);
    if (!h.r.ok || !h.r.codigo) { res.cayeron.push(h.i + 1); res.avisos.push(`El animador no pudo animar la escena ${h.i + 1} («${h.a.sujeto}»: ${h.r.errores.join(" ").slice(0, 160)}): queda como «${h.e.formato}».`); continue; }
    const base = { ...(h.e as unknown as Record<string, unknown>) };
    delete base.camara; delete base.mundo; delete base.encuadre;
    // en «limpio» el texto de la escena va DENTRO del dibujo (cartel de capítulo): el motor no le pone otra capa encima
    const nueva = { ...base, formato: "simulacion", planos: false, datos: { idea: h.idea, codigo: h.r.codigo, estilo: h.a.estilo, capa: h.capa.capa, ...(h.capa.rotulo && !visual ? { rotulo: h.capa.rotulo } : {}), ...(h.capa.valor && !visual ? { valor: h.capa.valor } : {}) } };
    const prueba = validarGuion({ ...g, escenas: g.escenas.map((x, j) => (j === h.i ? nueva : x)) }, cat);
    if (!prueba.ok || !prueba.guion) { res.cayeron.push(h.i + 1); res.avisos.push(`La animación de la escena ${h.i + 1} no entró al guion (${prueba.errores.join(" ").slice(0, 160)}): queda como «${h.e.formato}».`); continue; }
    g.escenas[h.i] = prueba.guion.escenas[h.i];
    res.animadas.push(h.i + 1);
  }
  if (res.animadas.length) res.avisos.push(`Animador: ${res.animadas.length} escena(s) animada(s) (${res.animadas.join(", ")}) en paralelo (hasta ${tope} a la vez, ${res.llamadas} llamada(s))${res.cayeron.length ? `; ${res.cayeron.join(", ")} quedaron como texto` : ""}.`);
  return res;
}


// ---------------------------------------------------------------- animarEscena: la API reutilizable del animador (con OJO) — 2026-11-21
/**
 * Lo que un director (la cadena del director) le pasa al animador por escena. Todo en unidades lógicas del cuadro (1080 x 1920 en 9:16).
 *   sujetos · accion (qué hace) · momento_clave · interaccion · estilo 2d|3d · paleta · camara · luz · cajaTexto (la franja del texto que la animación respeta).
 */
export interface SpecEscenaAnimada {
  previo?: string; corregir?: string[];
  escena?: number; sujetos: string | string[]; accion: string; momento_clave?: string; interaccion?: string; estilo?: "2d" | "3d";
  paleta?: Record<string, string>; camara?: string; luz?: string; cajaTexto?: CajaZona; capa?: { tipo: CapaTexto; texto: string; valor?: string };
  dur?: number; aspecto?: string; red?: string; contexto?: string; semilla?: number; trazo?: number; tecnicas?: TecnicaEscena[];
  /** Producción (2026-11-22): zona útil REAL (solo se descuentan subtítulo y texto) + regla «composicion» + cortes de plano internos. */ zonaUtil?: boolean;
  tecnica?: string; bloqueo?: string; gancho?: boolean;
  /** Estilo visual global del video (Director de arte). */ visual?: EstiloVisual;
  /** Producción de la corrida e ids del reparto de la escena (continuidad fijada por el host). */ produccion?: ProduccionCaja; sujetosIds?: string[];
}
/**
 * OJO: tras validar en la caja, el animador ve 4-5 cuadros de SU escena (hoja PNG con las zonas marcadas) y corrige (máx. `vueltas`, 2).
 *  - `ver(sistema, prompt, rutaImagen)`: el MISMO modelo mira la imagen (p. ej. el CLI de Claude con la herramienta Read sobre `carpeta`).
 *  - sin `ver`: el modelo recibe una DESCRIPCIÓN MEDIDA de la hoja (movimiento y ocupación de zonas por cuadro) por su llamada normal.
 */
export interface OjoAnimador { ver?: (sistema: string, prompt: string, rutaImagen: string) => Promise<string>; vueltas?: number; carpeta?: string; cuadros?: number }
export interface MedidaEscena { movimiento: number; zonaTexto: number; zonaSubtitulo: number; cuadros: MedidaOjo[]; /** Regla «composicion» medida en la caja (si el pedido trae zona útil y el validador sabe medir). */ composicion?: ComposicionEscena }
export interface ComposicionEscena { medida: MedidaComposicion; ok: boolean; fallas: string[]; detalle: string }
export interface ResultadoEscenaAnimada extends ResultadoSimulacion {
  ojo?: { modo: "imagen" | "medida"; vueltas: number; antes: MedidaEscena; despues: MedidaEscena; hojas: string[]; notas: string[]; corrigio: boolean };
  /** «composicion» del código entregado (tercios, bordes, cortes de plano, gancho). */ composicion?: ComposicionEscena;
}
export const OJO_VUELTAS = 2;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** Resumen de una hoja: fracción de cuadros que se mueven (cambio ≥ MOV de la hoja de contacto en 0,2 s) y ocupación media de cada zona. */
export function medidaDeHoja(h: Pick<HojaOjo, "medidas">, umbral = 0.02): MedidaEscena {
  const ms = h.medidas, conMov = ms.filter(m => m.mov !== null), media = (k: number) => (ms.length ? r3(ms.reduce((a, m) => a + (m.zonas[k] ?? 0), 0) / ms.length) : 0);
  return { movimiento: conMov.length ? r3(conMov.filter(m => (m.mov ?? 0) >= umbral).length / conMov.length) : 0, zonaTexto: media(0), zonaSubtitulo: media(1), cuadros: ms };
}
/** Descripción medida de la hoja (lo que «ve» un modelo sin imagen): por cuadro, cuánto cambia en 0,2 s y cuánto ocupa la franja del texto y la del subtítulo. */
export function descripcionMedida(m: MedidaEscena): string {
  const pc = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10} %`);
  return [`Movimiento: en ${Math.round(m.movimiento * 100)} % de los cuadros cambia al menos 2 % del cuadro en 0,2 s (la hoja del video exige ≥ 50 %). Zona del texto ocupada en promedio ${pc(m.zonaTexto)} (máx 30 %), zona del subtítulo ${pc(m.zonaSubtitulo)} (máx 30 %).`,
    ...m.cuadros.map(c => `- t=${c.t} s: cambia ${pc(c.mov)} en 0,2 s · texto ${pc(c.zonas[0] ?? 0)} · subtítulo ${pc(c.zonas[1] ?? 0)}`),
    ...(m.composicion ? [`Composición (regla «composicion»): ${m.composicion.ok ? "PASA" : "FALLA"} · ${m.composicion.detalle}`] : [])].join("\n");
}
/** El pedido del animador a partir del spec de un director. */
/** Margen seguro (px lógicos) que se le pide al animador dentro del área útil de una producción. */
export const MARGEN_SEGURO_PRODUCCION = 48;
/**
 * (Canelo 2026-11-28: 3 de 7 escenas sin animar): al animador se le decía «zona útil y 273–1370, subtítulo y 1370–1600, lo decorativo va a sangre BAJO el subtítulo», pero en una
 * producción el host recorta desde `banda` (1176) y pinta ahí el zócalo: dibujaba donde se le dijo y la caja lo rechazaba 3 veces. Con producción, el área útil y la franja del pedido son las REALES.
 */
export function zonasDeProduccion<T extends { util?: CajaZona; zonas?: { texto: CajaZona; subtitulos: CajaZona } }>(p: T, banda: number | undefined, alto: number, ancho = 1080): T {
  if (!banda || banda <= 0 || banda >= alto || !p.zonas) return p;
  const tope = banda - MARGEN_SEGURO_PRODUCCION, subtitulos: CajaZona = { x: 0, y: banda, w: ancho, h: alto - banda, nombre: "franja del subtítulo (la pinta y la recorta el motor)" };
  const util = p.util ? { ...p.util, h: Math.max(100, Math.min(p.util.h, tope - p.util.y)) } : p.util;
  return { ...p, zonas: { ...p.zonas, subtitulos }, ...(util ? { util } : {}) };
}
function pedidoDeSpecBase(s: SpecEscenaAnimada): PedidoSimulacion {
  const sujetos = (Array.isArray(s.sujetos) ? s.sujetos : [s.sujetos]).map(x => txt(x)).filter(Boolean).join(", "), z = zonasDeAspecto(s.aspecto ?? "9:16", s.red ?? "generico");
  const zu = s.zonaUtil ? zonaUtilDeAspecto(s.aspecto ?? "9:16", s.red ?? "generico", { conTexto: !!s.capa?.texto || !!s.cajaTexto }) : undefined;
  const accion: AccionEscena = { sujeto: sujetos.slice(0, 120), que_hace: txt(s.accion).slice(0, 220), momento_clave: txt(s.momento_clave) || txt(s.accion).slice(0, 220), estilo: s.estilo === "3d" ? "3d" : "2d" };
  return { idea: ideaDeAccion(accion), estilo: accion.estilo, accion, dur: s.dur ?? 5, aspecto: s.aspecto ?? "9:16", zonas: zu ? { texto: s.cajaTexto ? { ...s.cajaTexto, nombre: "del texto (arriba)" } : zu.texto, subtitulos: zu.subtitulos } : { texto: s.cajaTexto ?? z.texto, subtitulos: z.subtitulos }, trazo: s.trazo ?? TRAZO_ANIMACION,
    ...(s.corregir?.length ? { corregir: s.corregir, previo: s.previo } : {}),
    ...(zu ? { util: s.cajaTexto ? { ...zu.util, y: s.cajaTexto.y + s.cajaTexto.h, h: zu.subtitulos.y - s.cajaTexto.y - s.cajaTexto.h } : zu.util } : {}), ...(s.tecnica ? { tecnica: s.tecnica } : {}), ...(s.bloqueo ? { bloqueo: s.bloqueo } : {}), ...(s.gancho ? { gancho: true } : {}),
    ...(s.escena ? { escena: s.escena } : {}), ...(s.paleta ? { paleta: s.paleta } : {}), ...(s.capa ? { capa: s.capa } : {}), ...(s.contexto ? { contexto: s.contexto } : {}), ...(s.semilla !== undefined ? { semilla: s.semilla } : {}),
    ...(s.interaccion ? { interaccion: s.interaccion } : {}), ...(s.camara ? { camara: s.camara } : {}), ...(s.luz ? { luz: s.luz } : {}), ...(s.tecnicas?.length ? { tecnicas: s.tecnicas } : {}), ...(s.visual ? { visual: s.visual } : {}),
    ...(s.produccion ? { produccion: s.produccion, sujetosIds: s.sujetosIds ?? [] } : {}) };
}
/** El pedido ya armado, con las zonas reales de la producción (si la tiene). */
const pedidoReal = (p: PedidoSimulacion): PedidoSimulacion => zonasDeProduccion(p, p.produccion?.banda, (TAM[p.aspecto ?? "9:16"] ?? TAM["9:16"])[1], (TAM[p.aspecto ?? "9:16"] ?? TAM["9:16"])[0]);
export function pedidoDeSpec(s: SpecEscenaAnimada): PedidoSimulacion { return pedidoReal(pedidoDeSpecBase(s)); }
export function promptSistemaOjo(): string {
  return [promptSistemaSimulacion(), "",
    "AHORA ERES EL OJO DE TU PROPIA ESCENA: ya escribiste el código y pasó la prueba técnica. Miras cuadros reales de tu escena (o su medida) y decides si se entiende y se ve bien en un teléfono:",
    "¿se ve el SUJETO actuando en todos los cuadros, grande y en la zona útil? ¿se nota el MOMENTO CLAVE? ¿algo invade la franja del texto o del subtítulo (marcadas con línea roja discontinua)? ¿hay cuadros vacíos o con el sujeto chico? ¿la paleta y el trazo son los pedidos?",
    "COMPOSICIÓN (si viene medida): ¿el dibujo llena el cuadro por tercios o queda todo arriba con la mitad de abajo vacía? ¿hay piezas cortadas contra el borde? ¿la cámara cambia de plano cada 2–3 s? ¿el gancho se mueve desde el primer cuadro? Si la regla «composicion» FALLA, corrige eso primero.",
    "Respondes SOLO un JSON: {\"vi\":\"<qué ves en los cuadros, en una frase>\",\"ok\":true} si está bien, o {\"vi\":\"…\",\"cambios\":\"<qué corriges>\",\"codigo\":\"<el cuerpo COMPLETO corregido>\"} si hay que corregir. Mismo contrato de código que antes.",
  ].join("\n");
}
export function promptUsuarioOjo(p: PedidoSimulacion, codigo: string, m: MedidaEscena, o: { imagen?: string; vuelta: number }): string {
  return [promptUsuarioSimulacion(p),
    o.imagen ? `HOJA DE TU ESCENA (vuelta ${o.vuelta}): mira la imagen ${o.imagen} (usa la herramienta Read sobre esa ruta). Son ${m.cuadros.length} cuadros en orden (${m.cuadros.map(c => `${c.t} s`).join(", ")}); las zonas libres van con línea roja discontinua.` : `HOJA DE TU ESCENA (vuelta ${o.vuelta}): no puedes ver la imagen; esta es la descripción MEDIDA de ${m.cuadros.length} cuadros:`,
    `LO MEDIDO:\n${descripcionMedida(m)}`, `TU CÓDIGO ACTUAL:\n${codigo.slice(0, 7000)}`].join("\n\n");
}
const leerOjo = (t: string): { ok: boolean; vi: string; cambios: string; codigo?: string } => {
  try { const o = parseGuion(String(t ?? "").trim()) as Record<string, unknown>; if (o && typeof o === "object") return { ok: o.ok === true && typeof o.codigo !== "string", vi: txt(o.vi), cambios: txt(o.cambios), ...(typeof o.codigo === "string" && o.codigo.trim() ? { codigo: o.codigo.trim() } : {}) }; } catch { /* no es JSON */ }
  const c = extraerCodigo(t); return { ok: false, vi: "", cambios: "", ...(c.codigo && /ctx\.|THREE\./.test(c.codigo) ? { codigo: c.codigo } : {}) };
};
/**
 * ANIMA UNA ESCENA: escribe el código con el modelo (primer intento + 2 reintentos con el motivo de la caja), y con `ojo` renderiza su hoja, se la muestra al
 * MISMO modelo y aplica su corrección si pasa la caja (máx. 2 vueltas). Mide antes y después (movimiento y ocupación de zonas). Reutilizable por cualquier director.
 */
export async function animarEscena(spec: SpecEscenaAnimada | PedidoSimulacion, o: { modelo: NivelDirector[]; validador: Pick<Validador, "validar" | "hoja" | "medir">; ojo?: OjoAnimador | false; reintentos?: number; aviso?: (s: string) => void;
  /** ANIMATIC BARATO (2026-11-22): 1 intento, sin ojo y sin validación estricta de movimiento ni de franjas (basta que corra, no salga vacío y se lea). */ barato?: boolean }): Promise<ResultadoEscenaAnimada> {
  const p0: PedidoSimulacion = "idea" in spec ? spec : pedidoDeSpec(spec), p: PedidoSimulacion = o.barato ? { ...p0, borrador: true } : p0;
  const r = aceptarMejorIntento(await escribirSimulacion(p, o.modelo, s => o.validador.validar(s, o.barato ? ANIMATIC_LAXO : undefined), { reintentos: o.barato ? 0 : o.reintentos }));
  if (!r.ok || !r.codigo || o.barato) return r;
  if (!o.ojo) { const c = await medirEscena(p, r.codigo, o.validador); return c ? { ...r, composicion: c } : r; }
  const nivel = o.modelo.find(n => n.nombre === r.nivel) ?? o.modelo.find(n => n.fijo) ?? nivelesFuertes(o.modelo)[0];
  const rv = await revisarConOjo(p, r.codigo, nivel, { validador: o.validador, ojo: o.ojo, ...(o.aviso ? { aviso: o.aviso } : {}) });
  return { ...r, codigo: rv.codigo, llamadas: r.llamadas + rv.llamadas, ojo: rv.ojo, ...(rv.ojo.despues.composicion ? { composicion: rv.ojo.despues.composicion } : {}) };
}
/**
 * (2026-11-29, el autor rechazó 3 piezas con 13 de 19 escenas en el títere del animatic): si ningún intento pasa TODAS las validaciones pero alguno EJECUTA, se entrega ese
 * mejor intento (la animación del animador) y lo que no pasó queda como aviso de estilo para el informe y el juez. Solo sin ningún intento que ejecute sigue `ok: false`.
 */
export function aceptarMejorIntento(r: ResultadoSimulacion): ResultadoSimulacion {
  if (r.ok || !r.mejor) return r;
  const m = r.mejor, estilo = m.errores.map(e => `observación para corregir (intento ${m.intento}): ${e}`);
  return { ...r, ok: true, codigo: m.codigo, nivel: m.nivel, errores: [], ...(m.medidas ? { medidas: m.medidas } : {}), avisos: [...(m.medidas?.avisos ?? []), ...estilo], estiloPendiente: m.errores };
}
/** Caja aflojada del animatic: no exige movimiento-real por instantes y tolera más dibujo en las franjas (es un borrador para leer el bloqueo). */
export const ANIMATIC_LAXO: OpcionesValidar = { movPares: 0, zonaMax: 0.6 };
/** «composicion» del código de una escena (solo con zona útil y un validador que mide). Nunca lanza: sin medida devuelve undefined. */
export async function medirEscena(p: PedidoSimulacion, codigo: string, v: Pick<Validador, "medir">): Promise<ComposicionEscena | undefined> {
  if (!p.util || !p.zonas || !v.medir) return undefined;
  const [w, h] = TAM[p.aspecto ?? "9:16"] ?? TAM["9:16"];
  try {
    // producción con franja del subtítulo: esa franja la pinta el host (no es dibujo del animador) y los tercios se miden dentro de la escena
    const banda = p.produccion?.banda, excluir = [...zonasLibresDe(p.zonas), ...(banda ? [{ x: 0, y: banda, w, h: h - banda, nombre: "franja del subtítulo" }] : [])];
    const m = await v.medir({ codigo, estilo: p.estilo, semilla: p.semilla ?? 7, w, h, len: p.dur ?? 5, ...(p.paleta ? { paleta: p.paleta } : {}), ...(p.produccion ? { produccion: p.produccion } : {}) }, { excluir, ...(banda ? { alto: banda } : {}) });
    return { medida: m, ...reglaComposicion(m, { gancho: !!p.gancho }) };
  } catch { return undefined; }
}
/** El ojo sobre un código YA validado: hoja → el mismo modelo la mira (imagen o medida) → corrige si pasa la caja y no empeora lo medido (máx. 2 vueltas). */
export async function revisarConOjo(p0: PedidoSimulacion, codigoInicial: string, nivel: NivelDirector | undefined, o: { validador: Pick<Validador, "validar" | "hoja" | "medir">; ojo: OjoAnimador; aviso?: (s: string) => void }): Promise<{ codigo: string; llamadas: number; ojo: NonNullable<ResultadoEscenaAnimada["ojo"]> }> {
  const p = pedidoReal(p0), ojo = o.ojo, [w, h] = TAM[p.aspecto ?? "9:16"] ?? TAM["9:16"], zv = zonasDeValidacion(p);
  const specDe = (codigo: string): SpecSimulacion => ({ codigo, estilo: p.estilo, semilla: p.semilla ?? 7, w, h, len: p.dur ?? 5, ...zv, ...(p.produccion ? { produccion: p.produccion } : {}) });
  const carpeta = ojo.carpeta ?? fs.mkdtempSync(path.join(os.tmpdir(), "pradera-ojo-")), hojas: string[] = [], notas: string[] = [];
  const mirar = async (codigo: string, v: number): Promise<{ m: MedidaEscena; ruta: string }> => {
    const hj = await o.validador.hoja(specDe(codigo), { cuadros: ojo.cuadros ?? 5 }), ruta = path.join(carpeta, `ojo-escena-${p.escena ?? 0}-v${v}.png`);
    fs.mkdirSync(carpeta, { recursive: true }); fs.writeFileSync(ruta, Buffer.from(hj.png.replace(/^data:image\/png;base64,/, ""), "base64")); hojas.push(ruta);
    const comp = await medirEscena(p, codigo, o.validador);
    return { m: { ...medidaDeHoja(hj), ...(comp ? { composicion: comp } : {}) }, ruta };
  };
  let codigo = codigoInicial, llamadas = 0, corrigio = false, modo: "imagen" | "medida" = ojo.ver ? "imagen" : "medida";
  let vista = await mirar(codigo, 0); const antes = vista.m;
  const vueltas = Math.max(0, Math.min(OJO_VUELTAS, ojo.vueltas ?? OJO_VUELTAS)); let hechas = 0;
  for (let v = 1; v <= vueltas && nivel; v++) {
    if (nivel.agotado?.()) { notas.push(`vuelta ${v}: ${nivel.nombre} sin cupo, no se llama`); break; }
    hechas++; llamadas++;
    let t = "";
    try { t = modo === "imagen" ? await ojo.ver!(promptSistemaOjo(), promptUsuarioOjo(p, codigo, vista.m, { imagen: vista.ruta, vuelta: v }), vista.ruta) : await nivel.ia(promptSistemaOjo(), promptUsuarioOjo(p, codigo, vista.m, { vuelta: v })); }
    catch (err) { notas.push(`vuelta ${v}: el ojo falló (${(err as Error).message.slice(0, 160)})`); if (modo === "imagen") { modo = "medida"; continue; } break; }
    const lo = leerOjo(t);
    if (modo === "imagen" && /no (puedo|pude) (ver|leer|abrir)|can(no|')t (see|read|open)|no tengo acceso/i.test(lo.vi + " " + t.slice(0, 400))) { notas.push(`vuelta ${v}: el modelo no pudo leer la imagen; sigo con la descripción medida`); modo = "medida"; continue; }
    notas.push(`vuelta ${v} (${modo}): ${lo.vi || "(sin descripción)"}${lo.cambios ? ` → ${lo.cambios}` : ""}`);
    if (lo.ok && vista.m.composicion?.ok === false) {
      notas.push(`vuelta ${v}: la composición sigue fallando según la medición; se pide una corrección con los bordes y planos detectados`);
      modo = "medida";
      continue;
    }
    o.aviso?.(`  [ojo] escena ${p.escena ?? "?"} vuelta ${v}: ${lo.ok ? "aprobada" : lo.codigo ? "corrige" : "sin cambios"} · ${(lo.vi || "").slice(0, 100)}`);
    if (lo.ok || !lo.codigo) break;
    const pre = [...SIM.prechequeo(lo.codigo), ...revisionEstatica(p, lo.codigo)], val = pre.length ? { ok: false, errores: pre } : await o.validador.validar(specDe(lo.codigo)).catch(err => ({ ok: false, errores: [String((err as Error).message)] }));
    if (!val.ok) { notas.push(`vuelta ${v}: la corrección no pasó la caja (${val.errores.join(" ").slice(0, 200)}); queda el código anterior`); break; }
    const nueva = await mirar(lo.codigo, v);
    // una corrección que empeora lo medido (se mueve menos o invade el texto) no se acepta
    if (nueva.m.movimiento + 1e-9 < vista.m.movimiento - 0.2 || nueva.m.zonaTexto > Math.max(0.3, vista.m.zonaTexto + 0.1)) { notas.push(`vuelta ${v}: la corrección empeora lo medido (movimiento ${vista.m.movimiento} → ${nueva.m.movimiento}, texto ${vista.m.zonaTexto} → ${nueva.m.zonaTexto}); queda el código anterior`); break; }
    if (vista.m.composicion?.ok && nueva.m.composicion && !nueva.m.composicion.ok) { notas.push(`vuelta ${v}: la corrección rompe la composición (${nueva.m.composicion.fallas.join("; ").slice(0, 200)}); queda el código anterior`); break; }
    codigo = lo.codigo; vista = nueva; corrigio = true;
  }
  return { codigo, llamadas, ojo: { modo, vueltas: hechas, antes, despues: vista.m, hojas, notas, corrigio } };
}
