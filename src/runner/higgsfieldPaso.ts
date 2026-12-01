/**
 * Tarjeta «Clip de video (Higgsfield)»: la lógica del paso, sin VS Code (el motor solo le inyecta cuenta, red, disco y la medición del gasto).
 *
 * Contrato con la plantilla (respaldo): el paso NUNCA corta la corrida por Higgsfield. Con o sin llave, con tope alcanzado, saldo agotado, contenido rechazado
 * o tiempo agotado devuelve `{generado:false, archivo:"", aviso, motivo}` y la plantilla sigue con su motor de siempre (condición `{{steps.x.generado}}`).
 * Solo una tarjeta mal armada (sin prompt ni destino) es error de configuración y sí falla, antes de gastar.
 *
 * TOPES DE PLATA: se RESERVAN de forma síncrona (comprobar + sumar, sin ningún await entre una cosa y la otra) y ANTES de pedir el clip; el contador es un solo objeto
 * compartido por toda la corrida (ramas y subflujos). Revisar y sumar después de un await no es un tope: seis ramas a la vez lo pasarían. La reserva se devuelve solo
 * si la creación falla SIN posibilidad de cobro (llave rechazada, sin saldo, parámetros, límite); ante una falla ambigua (red, 5xx) se conserva.
 */
import * as nodePath from "node:path";
import { tapar } from "./llaves";
import { HiggsError, HIGGS_ESPERA_MS, HIGGS_MODELO, HIGGS_USD_POR_CLIP, armarPedido, costoEstimado, crearClip, descargarClip, esperarClip, exigirLlave, motivoTope, type CodigoHiggs, type GastoHiggs, type HiggsCfg, type HiggsLlave, type PedidoClip, type TopesHiggs } from "./higgsfield";

export interface PasoHiggs { prompt?: unknown; imagen?: unknown; duracion?: unknown; aspecto?: unknown; sonido?: unknown; modelo?: unknown; path?: unknown; espera?: unknown; account?: unknown }
export interface ResultadoHiggs { ok: boolean; generado: boolean; archivo: string; aviso: string; motivo: CodigoHiggs | ""; costoUsd: number; requestId: string; clips: number; gastoUsd: number }
export interface DepsHiggs {
  /** Llave de la cuenta elegida (SecretStorage) y su id (el tope diario es por cuenta). Puede lanzar si no hay cuenta o le falta el secreto. */
  llave: (ref: string) => Promise<Partial<HiggsLlave> & { cuenta?: string }>;
  http: Pick<HiggsCfg, "fetch" | "base" | "dormir" | "ahora" | "uuid">;
  topes: TopesHiggs; usdPorClip: number;
  /** Contador de la corrida (mismo objeto en todos los pasos de esa corrida, también entre ramas y subflujos). */
  gasto: GastoHiggs;
  /** Tope diario por cuenta, persistido. `reservar` es síncrono: `undefined` = reservado; si no, el motivo. Sin él no hay tope diario (solo pruebas). */
  dia?: { reservar: (cuenta: string, usd: number) => string | undefined; devolver: (cuenta: string, usd: number) => void };
  /** Prueba en seco (la tarjeta se ejecuta para ver el recorrido): jamás llama a la API, sin importar cómo esté marcada la tarjeta. */
  seco?: boolean;
  leerArchivo: (ruta: string) => Promise<Uint8Array>; escribirArchivo: (ruta: string, bytes: Uint8Array) => Promise<void>;
  resolverRuta: (ruta: string) => string;
  /** Mide el costo en la tarjeta, la corrida y la marca (el motor lo manda a `anotarLlm`). */
  anotar: (a: { costUsd: number; model: string; prompt: string; ms: number }) => void;
  log: (t: string) => void;
}

const TIPOS: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };
const redondeo = (n: number) => Math.round(n * 10000) / 10000;
const vacio = (g: GastoHiggs): Omit<ResultadoHiggs, "aviso" | "motivo"> => ({ ok: false, generado: false, archivo: "", costoUsd: 0, requestId: "", clips: g.clips, gastoUsd: redondeo(g.usd) });
const num = (v: unknown): number | undefined => (v === undefined || v === null || String(v).trim() === "" ? undefined : Number(v));
const si = (v: unknown): boolean | undefined => { const t = String(v ?? "").trim().toLowerCase(); return t === "" ? undefined : ["si", "sí", "true", "1", "on"].includes(t); };
/** Fallas en las que la API NO pudo haber cobrado: ahí se devuelve la reserva. */
const SIN_COBRO: ReadonlySet<CodigoHiggs> = new Set(["sin_llave", "llave_invalida", "sin_saldo", "parametros", "limite"]);

export async function pasoHiggsfield(p: PasoHiggs, d: DepsHiggs): Promise<ResultadoHiggs> {
  const prompt = String(p.prompt ?? "").trim(), destino = String(p.path ?? "").trim();
  if (!prompt) throw new Error("Falta el prompt del clip de Higgsfield.");
  if (!destino) throw new Error("Falta dónde guardar el clip (.mp4).");
  let llave: Partial<HiggsLlave> & { cuenta?: string } = {}, cobrado = 0, reserva: { cuenta: string; usd: number } | undefined;
  const liberar = () => { if (!reserva) return; d.gasto.clips = Math.max(0, d.gasto.clips - 1); d.gasto.usd = Math.max(0, d.gasto.usd - reserva.usd); d.dia?.devolver(reserva.cuenta, reserva.usd); reserva = undefined; };
  const fallo = (e: unknown): ResultadoHiggs => {
    const m = e instanceof HiggsError ? e : new HiggsError("fallo", `Higgsfield falló: ${e instanceof Error ? e.message : String(e)}`);
    if (reserva && SIN_COBRO.has(m.codigo) && !cobrado) liberar();
    const aviso = `${tapar(m.message, llave.keyId, llave.secret)} Se sigue con el motor de la plantilla.`;
    d.log(`aviso: ${aviso}`);
    return { ...vacio(d.gasto), costoUsd: cobrado, aviso, motivo: m.codigo };
  };
  if (d.seco) {
    const aviso = "Prueba en seco: no se pidió ningún clip a Higgsfield ni se gastó nada. Se sigue con el motor de la plantilla.";
    d.log(`aviso: ${aviso}`);
    return { ...vacio(d.gasto), aviso, motivo: "seco" };
  }
  try {
    // 1) llave: sin ella no se toca la red
    try { llave = await d.llave(String(p.account ?? "").trim()); }
    catch (e) { throw new HiggsError("sin_llave", `Higgsfield no está conectado: ${tapar(e instanceof Error ? e.message : e).slice(0, 200)} No se llamó a la red ni se gastó nada.`); }
    exigirLlave({ llave });
    // 2) pedido válido (con la imagen leída): todo lo que puede esperar va ANTES de reservar
    const dur = num(p.duracion), modelo = String(p.modelo ?? "").trim() || HIGGS_MODELO;
    const ped: PedidoClip = { prompt, modelo, ...(dur !== undefined ? { duracion: dur } : {}), ...(String(p.aspecto ?? "").trim() ? { aspecto: String(p.aspecto).trim() } : {}), ...(si(p.sonido) !== undefined ? { sonido: si(p.sonido) } : {}) };
    const img = String(p.imagen ?? "").trim();
    if (img) {
      if (/^https:\/\//i.test(img)) ped.imagen = img;
      else {
        const ruta = d.resolverRuta(img), tipo = TIPOS[nodePath.extname(ruta).toLowerCase()];
        if (!tipo) throw new HiggsError("parametros", "La imagen de referencia debe ser JPEG, PNG, WebP o GIF.");
        let bytes: Uint8Array; try { bytes = await d.leerArchivo(ruta); } catch { throw new HiggsError("parametros", `No existe la imagen de referencia: ${nodePath.basename(ruta)}.`); }
        ped.imagen = { bytes, tipo };
      }
    }
    armarPedido(ped);
    // 3) RESERVA SÍNCRONA (sin await de aquí hasta que el contador quedó sumado): corrida y día, o ninguno
    const costo = costoEstimado(dur, d.usdPorClip || HIGGS_USD_POR_CLIP), cuenta = llave.cuenta || "cuenta";
    const tope = motivoTope(d.gasto, d.topes, costo);
    if (tope) throw new HiggsError("tope", tope);
    const topeDia = d.dia?.reservar(cuenta, costo);
    if (topeDia) throw new HiggsError("tope", topeDia);
    d.gasto.clips += 1; d.gasto.usd += costo; reserva = { cuenta, usd: costo };
    // 4) crear → si falla sin cobro posible se devuelve la reserva (en `fallo`); si el servicio lo aceptó, ya es gasto
    const cfg: HiggsCfg = { ...d.http, llave, log: t => d.log(t) }, t0 = Date.now();
    const trabajo = await crearClip(cfg, ped);
    cobrado = costo;
    d.anotar({ costUsd: costo, model: `higgsfield/${modelo}`, prompt, ms: 0 });
    d.log(`clip ${trabajo.requestId}: esperando (estimado US$ ${costo.toFixed(2)}; corrida ${d.gasto.clips}/${d.topes.maxClips} clips, US$ ${d.gasto.usd.toFixed(2)})`);
    const esp = num(p.espera);
    const listo = await esperarClip(cfg, trabajo, { esperaMs: esp && esp > 0 ? esp * 1000 : HIGGS_ESPERA_MS });
    const bytes = await descargarClip(cfg, listo.videoUrl);
    const archivo = d.resolverRuta(destino.toLowerCase().endsWith(".mp4") ? destino : `${destino}.mp4`);
    await d.escribirArchivo(archivo, bytes);
    d.log(`clip listo: ${nodePath.basename(archivo)} · ${Math.round((Date.now() - t0) / 1000)} s`);
    return { ok: true, generado: true, archivo, aviso: "", motivo: "", costoUsd: costo, requestId: listo.requestId, clips: d.gasto.clips, gastoUsd: redondeo(d.gasto.usd) };
  } catch (e) { return fallo(e); }
}
