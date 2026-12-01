import { aplicarImagenes } from "./director";
import { catalogo, guionDeTarjeta, parseGuion, type Catalogo, type Guion } from "./guion";

type Entrada = Parameters<typeof guionDeTarjeta>[0] & { imagenes?: unknown };
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const json = (v: unknown): unknown => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { return v; } };

/** Punto de entrada del render: valida el guion antes de recorrer escenas o generar audio. */
export function guionParaRender(c: Entrada, cat: Catalogo = catalogo()): Guion {
  const g = guionDeTarjeta(c, cat);
  const params = json(c.params);
  const entrada = c.guion !== undefined && c.guion !== "" ? c.guion : objeto(params) ? params.guion : undefined;
  const raw = entrada !== undefined && entrada !== null && entrada !== "" ? parseGuion(entrada) : undefined;
  // Las imágenes explícitas, incluso [], tienen prioridad sobre las de la salida del Director.
  const imagenes = json(c.imagenes ?? (objeto(raw) && !("escenas" in raw) ? raw.imagenes : undefined));
  const preparado = aplicarImagenes(g, Array.isArray(imagenes) ? imagenes : []);
  return guionDeTarjeta({ guion: preparado }, cat);
}
