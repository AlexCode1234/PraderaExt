/**
 * Aviso al COMPARTIR plantillas y bots (exportar o importar): si el contenido trae algo con forma de llave, token o contraseña,
 * se avisa y la persona decide. No bloquea en silencio: confirma («Continuar de todos modos») o cancela.
 *
 * Los patrones son los mismos que usa `scripts/barrido-secretos.mjs` (la prueba `test/seguridad-compartir.ts` comprueba que no se desalineen)
 * más las formas más comunes de llaves de servicios (OpenAI/ElevenLabs, GitHub, AWS, Google, Meta, JWT, claves privadas).
 * El VALOR nunca se devuelve ni se escribe en un mensaje: solo el tipo y la ruta dentro del JSON.
 */

export const PATRONES_LLAVE: ReadonlyArray<readonly [string, RegExp]> = [
  ["llave sk_ / sk- (OpenAI, ElevenLabs…)", /\bsk[_-][A-Za-z0-9_-]{20,}/],
  ["xi-api-key con un valor escrito", /xi-api-key["'`]?\s*[:=]\s*["'`][A-Za-z0-9_-]{16,}["'`]/i],
  ["token de bot de Telegram", /\b\d{8,10}:[A-Za-z0-9_-]{34,}\b/],
  ["llave de AWS", /\bAKIA[0-9A-Z]{16}\b/],
  ["token de GitHub", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["llave privada", /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["contraseña, llave o token con valor escrito", /\b(password|passwd|contrase[nñ]a|secret|api[_-]?key|token)["']?\s*[:=]\s*["'][^"'\s${}]{8,}["']/i],
  ["URL con usuario y contraseña", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]{4,}@[^\s/]+/i],
  // formas extra (no están en el barrido de archivos porque ahí darían falsos positivos en código)
  ["llave de Google (AIza…)", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["token de Meta / Facebook (EAA…)", /\bEAA[0-9A-Za-z]{20,}/],
  ["JWT (eyJ….….…)", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
];

export interface HallazgoLlave { ruta: string; tipo: string }

/** Quita las variables `{{vars.X}}`: son referencias, no valores. */
const sinVariables = (s: string) => s.replace(/\{\{[^}]*\}\}/g, "");

export function tipoDeLlave(texto: string): string | undefined {
  const t = sinVariables(texto);
  for (const [tipo, re] of PATRONES_LLAVE) if (re.test(t)) return tipo;
  return undefined;
}

/** Recorre un JSON y devuelve {ruta, tipo} de cada texto (o clave con valor) que parece una llave. Nunca devuelve el valor. */
export function hallazgosEnJson(raiz: unknown, max = 50): HallazgoLlave[] {
  const out: HallazgoLlave[] = [];
  const visto = new WeakSet<object>();
  const ir = (v: unknown, ruta: string) => {
    if (out.length >= max) return;
    if (typeof v === "string") {
      const tipo = tipoDeLlave(v);
      if (tipo) out.push({ ruta: ruta || "(raíz)", tipo });
      return;
    }
    if (!v || typeof v !== "object" || visto.has(v as object)) return;
    visto.add(v as object);
    if (Array.isArray(v)) { v.forEach((x, i) => ir(x, `${ruta}[${i}]`)); return; }
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      // «clave: valor» en un objeto: la forma de la barrido (password: "…") también aplica a pares clave/valor de JSON
      if (typeof x === "string") { const tipo = tipoDeLlave(`${JSON.stringify(k)}: ${JSON.stringify(x)}`); if (tipo && !out.some(h => h.ruta === (ruta ? `${ruta}.${k}` : k))) { out.push({ ruta: ruta ? `${ruta}.${k}` : k, tipo }); continue; } }
      ir(x, ruta ? `${ruta}.${k}` : k);
    }
  };
  ir(raiz, "");
  return out;
}

export function textoAviso(h: HallazgoLlave[], accion: "exportar" | "importar"): { mensaje: string; detalle: string } {
  const n = h.length;
  const lista = h.slice(0, 8).map(x => `• ${x.ruta} — ${x.tipo}`).join("\n") + (n > 8 ? `\n• … y ${n - 8} más` : "");
  return accion === "exportar"
    ? { mensaje: `Esta plantilla o bot parece traer ${n === 1 ? "una llave" : `${n} llaves`} escrita${n === 1 ? "" : "s"}. Quien reciba el archivo podría usarla.`,
        detalle: `${lista}\n\nLas llaves van en el almacén seguro de Pradera, no dentro de una plantilla: usa una variable secreta ({{vars.NOMBRE}}). Si exportas así, la llave sale en el archivo.` }
    : { mensaje: `El archivo que vas a importar parece traer ${n === 1 ? "una llave" : `${n} llaves`} escrita${n === 1 ? "" : "s"}.`,
        detalle: `${lista}\n\nNo uses llaves que vengan dentro de un archivo ajeno: pueden ser de otra persona o estar mal puestas. Si sigues, revísalo y cámbialas por tus propias variables secretas.` };
}

export type Preguntar = (mensaje: string, detalle: string, boton: string) => Promise<boolean>;

/** true = seguir (no hay nada raro, o la persona confirmó); false = cancelar. */
export async function confirmarSinLlaves(contenido: unknown, accion: "exportar" | "importar", preguntar: Preguntar): Promise<boolean> {
  const h = hallazgosEnJson(contenido);
  if (!h.length) return true;
  const { mensaje, detalle } = textoAviso(h, accion);
  return preguntar(mensaje, detalle, accion === "exportar" ? "Exportar de todos modos" : "Importar de todos modos");
}
