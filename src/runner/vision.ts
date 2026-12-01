import type { Connection } from "../types";

/**
 * VISIÓN COMO CAPACIDAD DEL MOTOR (ronda 7, 2026-11-28; Rin midió que nadie miró el video de Homura: juez y crítico corrían en «Codex (cli)» y el crítico se
 * declaraba ciego porque el código preguntaba por el NOMBRE del CLI, no por lo que el motor sabe hacer).
 *
 * Cada conexión declara cómo recibe una imagen; el juez del montaje y el crítico del animatic se enrutan por esta capacidad, nunca por proveedor:
 *  - «adjunto»: la imagen viaja en el pedido (API Anthropic/OpenAI con bloques de imagen; CLI de Codex con `--image`).
 *  - «leer»: el motor abre el archivo con su herramienta de lectura (CLI de Claude con Read como única herramienta, carpeta de la imagen como cwd).
 *  - undefined: no ve (Kiro, CLI propio, voz, imágenes, servidores compatibles que no lo declaran).
 * `aceptaImagen` en la conexión manda sobre lo que se deduce (un servidor local con un modelo de visión lo declara `true`; `false` apaga la visión).
 */
export type ModoVision = "adjunto" | "leer";

export function aceptaImagen(c: Pick<Connection, "type" | "cli" | "provider" | "kind" | "baseUrl" | "ollama" | "local"> & { aceptaImagen?: boolean } | undefined): ModoVision | undefined {
  if (!c) return undefined;
  if (c.type === "cloud" && c.kind && c.kind !== "text") return undefined;                 // imágenes, voz, ElevenLabs: no responden texto
  if (c.aceptaImagen === false) return undefined;
  if (c.type === "cli") {
    if (c.cli === "claude") return "leer";
    if (c.cli === "codex") return "adjunto";
    return undefined;                                                                       // kiro y CLI propio: no hay forma declarada de pasarle una imagen
  }
  if (c.provider === "anthropic") return "adjunto";
  if (c.provider === "openai") {
    if (c.aceptaImagen === true) return "adjunto";
    const oficial = !c.baseUrl || /^https:\/\/api\.openai\.com(?:\/|$)/i.test(c.baseUrl);
    return oficial && !c.ollama && !c.local ? "adjunto" : undefined;                      // compatibles (Ollama, LM Studio…): solo si lo declaran
  }
  return undefined;
}

/**
 * El motor con visión para una función (juez, crítico): la conexión configurada si ve; si no, la primera disponible que sí (en el orden de Conexiones).
 * `reemplazo` dice por qué no se usó la configurada. Sin ninguna: `ninguna` con el motivo que la pieza mostrará («sin revisión visual»).
 */
export function elegirMotorVision(todas: readonly Connection[], preferida: string | undefined): { conexion: Connection; modo: ModoVision; reemplazo?: string } | { ninguna: string } {
  const pref = preferida ? todas.find(c => c.id === preferida) : undefined, modo = aceptaImagen(pref);
  if (pref && modo) return { conexion: pref, modo };
  const otra = todas.find(c => aceptaImagen(c));
  const porque = pref ? `«${pref.name}» no recibe imágenes` : preferida ? `la conexión «${preferida}» no existe` : "no hay conexión configurada";
  if (otra) return { conexion: otra, modo: aceptaImagen(otra)!, reemplazo: `${porque}: uso «${otra.name}», que sí las recibe` };
  return { ninguna: `Sin revisión visual: ${porque} y ninguna conexión de Pradera recibe imágenes (configura una con visión en Conexiones).` };
}

/** Texto de costo de una llamada con imagen para el registro: USD si el motor lo informa, si no los tokens, si no «sin costo informado». */
export function costoDeLlamada(r: { costUsd?: number; tokens?: { input?: number; output?: number } } | undefined, ms: number, imagenes: number, bytes: number): string {
  const costo = typeof r?.costUsd === "number" ? `${r.costUsd.toFixed(4)} USD` : r?.tokens && (r.tokens.input || r.tokens.output) ? `${r.tokens.input ?? 0} tokens de entrada y ${r.tokens.output ?? 0} de salida` : "sin costo informado por el motor";
  return `${imagenes} imagen(es), ${(bytes / 1024).toFixed(0)} KB, ${(ms / 1000).toFixed(1)} s, ${costo}`;
}
