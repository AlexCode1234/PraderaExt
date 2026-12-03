/**
 * Tarjeta «Imagen generada» y «Clip generado» (Higgsfield por su herramienta de terminal): la lógica del paso, sin VS Code (el motor le inyecta la herramienta ya construida con sus topes).
 *
 * Contrato con la plantilla (igual que el paso por API): el paso NUNCA corta la corrida. Sin herramienta, sin sesión, con tope alcanzado, contenido rechazado o error devuelve
 * `{generado:false, archivo:"", aviso, motivo}` y la plantilla sigue SIN material generado (condición `{{steps.x.generado}}`); NO cae al API con llave en silencio.
 * Solo una tarjeta mal armada (sin prompt ni destino) es error de configuración y falla antes de gastar. El archivo generado es contenido de IA: `ia:true` viaja en el resultado
 * para que la plantilla ponga la etiqueta en la publicación.
 * Los topes de créditos (corrida y día) viven en la herramienta (`higgsCli.ts`): reserva síncrona antes de cada espera, un contador por corrida.
 */
import * as nodePath from "node:path";
import { HiggsCliError, perfilGen, type HiggsCli } from "./higgsCli";

export type OpPasoCli = "imagen-ia" | "clip-ia" | "voz-ia";
export interface PasoCli { op?: unknown; prompt?: unknown; imagen?: unknown; imagenFin?: unknown; referenciasImagen?: unknown; referenciasVideo?: unknown; referenciasAudio?: unknown; calidad?: unknown; modelo?: unknown; vozId?: unknown; vozTipo?: unknown; vozMotor?: unknown; aspecto?: unknown; duracion?: unknown; path?: unknown; espera?: unknown }
export interface ResultadoPasoCli { ok: boolean; generado: boolean; archivo: string; aviso: string; motivo: string; creditos: number; id: string; modelo: string; segundos: number; /** Contenido generado con IA: la publicación debe llevar la marca. */ ia: boolean; /** Lo gastado en esta corrida hasta ahora (créditos). */ gastoCorrida: number }
export interface DepsPasoCli {
  cli: Pick<HiggsCli, "disponible" | "generar">;
  resolverRuta: (ruta: string) => string; existeArchivo: (ruta: string) => boolean;
  /** Prueba en seco: jamás llama a la herramienta. */ seco?: boolean;
  /** Lo gastado en la corrida (créditos), para el resultado. */ gastoCorrida?: () => number;
  log: (t: string) => void;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: unknown): number | undefined => (v === undefined || v === null || String(v).trim() === "" ? undefined : Number(v));

export function perfilVozHiggs(motor?: unknown, modeloPedido?: unknown): { modelo: string; params: Record<string,string>; max?: number } {
  const variante = motor === "elevenlabs" || motor === "seed_speech" ? motor : undefined;
  const modelo = String(modeloPedido ?? "").trim() || (variante ? "text2speech_v2" : "seed_audio");
  if (modelo === "text2speech_v2") return { modelo, params: { variant: variante ?? "elevenlabs" }, max: variante === "seed_speech" ? 15_000 : 5_000 };
  return { modelo, params: { format: "mp3" } };
}

export async function pasoHiggsCli(p: PasoCli, d: DepsPasoCli): Promise<ResultadoPasoCli> {
  const op = String(p.op ?? "") as OpPasoCli, tipo = op === "voz-ia" ? "voz" : op === "clip-ia" ? "video" : "imagen", prompt = String(p.prompt ?? "").trim(), destino = String(p.path ?? "").trim();
  if (op !== "imagen-ia" && op !== "clip-ia" && op !== "voz-ia") throw new Error(`Operación de Higgsfield desconocida: «${String(p.op)}» (imagen-ia, clip-ia o voz-ia).`);
  if (!prompt) throw new Error(`Falta el prompt de ${tipo === "voz" ? "la voz" : tipo === "video" ? "el clip" : "la imagen"} generado.`);
  if (!destino) throw new Error(`Falta dónde guardar ${tipo === "voz" ? "la voz (.mp3)" : tipo === "video" ? "el clip (.mp4)" : "la imagen (.png)"}.`);
  const gasto = () => Math.round((d.gastoCorrida?.() ?? 0) * 10000) / 10000;
  const vacio = (aviso: string, motivo: string): ResultadoPasoCli => { const a = `${aviso} Se sigue sin material generado.`; d.log(`aviso: ${a}`); return { ok: false, generado: false, archivo: "", aviso: a, motivo, creditos: 0, id: "", modelo: "", segundos: 0, ia: false, gastoCorrida: gasto() }; };
  if (d.seco) return vacio("Prueba en seco: no se generó nada con Higgsfield ni se gastó ningún crédito.", "seco");
  try {
    // 1) ¿la herramienta está lista? Si no, se dice qué hacer y se sigue
    const disp = await d.cli.disponible(); if (!disp.ok) return vacio(disp.motivo ?? "Higgsfield no está disponible.", "no_disponible");
    // 2) pedido válido: todo lo que puede esperar va ANTES de gastar
    const perfilVoz = tipo === "voz" ? perfilVozHiggs(p.vozMotor, p.modelo) : undefined;
    const perfil = perfilVoz ?? perfilGen(tipo as "video" | "imagen", p.calidad), modelo = String(p.modelo ?? "").trim() || perfil.modelo, params: Record<string, string | number> = { ...perfil.params };
    if (String(p.modelo ?? "").trim() && String(p.modelo).trim() !== perfil.modelo) { delete params.resolution; delete params.duration; }   // otro modelo: solo lo seguro (se pide su relación de aspecto); lo demás, por defecto del modelo
    if (perfilVoz) {
      if (perfilVoz.max && prompt.length > perfilVoz.max) throw new HiggsCliError("parametros", `La narración supera ${perfilVoz.max} caracteres. Divide el guion en tomas.`);
      const voiceId = String(p.vozId ?? "").trim(), voiceType = String(p.vozTipo ?? "preset");
      if (!voiceId || !["preset", "element"].includes(voiceType)) throw new HiggsCliError("parametros", "Elige una voz de Higgsfield y su tipo (preset o element).");
      params.voice_id = voiceId; params.voice_type = voiceType;
    }
    const asp = String(p.aspecto ?? "").trim(); if (asp && tipo !== "voz") params.aspect_ratio = asp;
    const dur = num(p.duracion); if (tipo === "video" && dur !== undefined && Number.isFinite(dur) && dur > 0) params.duration = Math.round(dur);
    const resolverMedio = (v: unknown): string => {
      const valor = String(v ?? "").trim();
      if (UUID.test(valor)) return valor;
      const ruta = d.resolverRuta(valor);
      if (!valor || !d.existeArchivo(ruta)) throw new HiggsCliError("parametros", `No existe el archivo de referencia: ${nodePath.basename(ruta)}.`);
      return ruta;
    };
    const lista = (v: unknown): string[] | undefined => {
      const filas = (Array.isArray(v) ? v : String(v ?? "").split(String.fromCharCode(10))).map(x => String(x).trim()).filter(Boolean);
      return filas.length ? filas.map(resolverMedio) : undefined;
    };
    const referencias = tipo === "voz" ? {} : {
      referenciasImagen: lista(p.referenciasImagen),
      ...(tipo === "video" ? { referenciasVideo: lista(p.referenciasVideo), referenciasAudio: lista(p.referenciasAudio),
        imagenFin: p.imagenFin ? resolverMedio(p.imagenFin) : undefined } : {}),
    };
    let imagenInicio: string | undefined; const img = String(p.imagen ?? "").trim();
    if (tipo === "video" && img) {
      if (UUID.test(img)) imagenInicio = img;
      else { const ruta = d.resolverRuta(img); if (!d.existeArchivo(ruta)) throw new HiggsCliError("parametros", `No existe la imagen de inicio: ${nodePath.basename(ruta)}.`); imagenInicio = ruta; }
    }
    const ruta = d.resolverRuta(destino), ext = nodePath.extname(ruta), conArchivo = /^\.(png|mp4|jpg|jpeg|webp|mp3)$/i.test(ext);
    const carpeta = conArchivo ? nodePath.dirname(ruta) : ruta, nombre = conArchivo ? nodePath.basename(ruta, ext) : `${tipo}-${Date.now().toString(36)}`;
    const esp = num(p.espera);
    // 3) generar (el tope de créditos por corrida y por día lo aplica la herramienta: reserva síncrona antes de esperar)
    const r = await d.cli.generar(tipo, modelo, { prompt, ...params }, { carpeta, nombre, ...referencias, ...(imagenInicio ? { imagenInicio } : {}), ...(esp && esp > 0 ? { esperaMs: esp * 1000 } : {}) });
    return { ok: true, generado: true, archivo: r.archivo, aviso: "", motivo: "", creditos: r.creditos, id: r.id, modelo: r.modelo, segundos: r.segundos, ia: true, gastoCorrida: gasto() };
  } catch (e) {
    const m = e instanceof HiggsCliError ? e : undefined;
    return vacio(m ? m.message.charAt(0).toUpperCase() + m.message.slice(1) + (/[.)]$/.test(m.message) ? "" : ".") : `Higgsfield falló: ${e instanceof Error ? e.message : String(e)}.`, m?.codigo ?? "fallo");
  }
}
