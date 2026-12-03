import type { LlmUsage } from "./types";

export interface TarifaIA {
  conexion: string;
  modelo: string;
  desde?: string;
  entradaUsdPorMillon: number;
  salidaUsdPorMillon: number;
  lecturaCacheUsdPorMillon?: number;
  escrituraCacheUsdPorMillon?: number;
}

const cantidad = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

// Equivalencia API Standard publicada para GPT-6 Luna, consultada 2026-12-03.
// Para una sesión Codex estima uso del modelo, no un cargo de la suscripción.
// https://developers.openai.com/api/docs/models/gpt-6-luna
const REFERENCIA_CODEX_LUNA: TarifaIA = {
  conexion: "codex", modelo: "gpt-6-luna", desde: "2026-12-03",
  entradaUsdPorMillon: 0.10, salidaUsdPorMillon: 0.50,
  lecturaCacheUsdPorMillon: 0.01, escrituraCacheUsdPorMillon: 0.125,
};

/** La tarifa usa entrada sin caché. Un cargo sin unidad o una tarifa incompleta no se estima. */
export function costoTarifado(tarifas: readonly TarifaIA[], conexion: string, modelo: string | undefined, usage: LlmUsage | undefined, at: string): number | undefined {
  if (!modelo || !usage || !cantidad(usage.input) || !cantidad(usage.output)) return;
  const corte = at.slice(0, 10);
  const t = tarifas.filter(x => x && x.conexion === conexion && x.modelo === modelo &&
    (!x.desde || (/^\d{4}-\d{2}-\d{2}$/.test(x.desde) && x.desde <= corte)))
    .sort((a,b) => (b.desde ?? "").localeCompare(a.desde ?? ""))[0];
  const tarifa = t ?? (conexion === REFERENCIA_CODEX_LUNA.conexion && modelo === REFERENCIA_CODEX_LUNA.modelo
    && corte >= REFERENCIA_CODEX_LUNA.desde! && usage.input + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0) <= 272_000 ? REFERENCIA_CODEX_LUNA : undefined);
  if (!tarifa || !cantidad(tarifa.entradaUsdPorMillon) || !cantidad(tarifa.salidaUsdPorMillon)) return;
  const lectura = usage.cacheRead ?? 0, escritura = usage.cacheWrite ?? 0;
  if (!cantidad(lectura) || !cantidad(escritura)) return;
  if ((lectura && !cantidad(tarifa.lecturaCacheUsdPorMillon)) || (escritura && !cantidad(tarifa.escrituraCacheUsdPorMillon))) return;
  return (usage.input * tarifa.entradaUsdPorMillon + usage.output * tarifa.salidaUsdPorMillon +
    lectura * (tarifa.lecturaCacheUsdPorMillon ?? 0) + escritura * (tarifa.escrituraCacheUsdPorMillon ?? 0)) / 1_000_000;
}

export interface TarifaMedio {
  conexion: string;
  modelo: string;
  unidad: "imagen" | "carácter";
  usdPorUnidad: number;
}

export function costoMedio(tarifas: readonly TarifaMedio[], conexion: string, modelo: string, unidad: TarifaMedio["unidad"], unidades: number) {
  const tarifa = tarifas.find(t => t?.conexion === conexion && t.modelo === modelo && t.unidad === unidad && cantidad(t.usdPorUnidad));
  return tarifa && cantidad(unidades) ? tarifa.usdPorUnidad * unidades : undefined;
}

/** Standard, endpoint de imágenes de OpenAI. Solo estima con el desglose del proveedor. */
export function costoImagenOpenAI(modelo: string, uso?: { output_tokens?: unknown; input_tokens_details?: { text_tokens?: unknown; image_tokens?: unknown }; input_tokens?: unknown }) {
  if (!/^gpt-image-2\.[56]-(sunburst|flare)$/.test(modelo) || !uso) return;
  const texto = uso.input_tokens_details?.text_tokens, imagen = uso.input_tokens_details?.image_tokens;
  const salida = uso.output_tokens;
  if (!cantidad(texto) || !cantidad(imagen) || !cantidad(salida) || uso.input_tokens !== texto + imagen) return;
  // https://developers.openai.com/api/docs/guides/image-generation
  return (texto * 5 + imagen * 8 + salida * 30) / 1_000_000;
}
