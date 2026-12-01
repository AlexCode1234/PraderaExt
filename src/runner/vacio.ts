/**
 * Guardia de CONTENIDO VACÍO (0.23.3). Caso real: la plantilla «Noticia → video con titular y cinta» corrió con la entrada NOTICIA vacía; la IA contestó «no se proporcionó
 * ninguna noticia» y el video salió con ese texto como titular («IA: noticia sin contenido disponible»). El flujo «terminó bien».
 * Módulo puro (sin VS Code). Va POR ESTRUCTURA primero: la tarjeta de video solo se frena si alguna ENTRADA vacía alimentó (directa o por tarjetas anteriores) lo que recibe.
 * Las frases de rechazo ("sin contenido", "no se proporcionó"…) son solo el respaldo, y solo cuentan cuando una entrada vacía alimentó la tarjeta: una noticia real que
 * diga «no disponible» no se confunde, porque no hay ninguna entrada vacía detrás.
 */

/** Rechazos y vacíos típicos de un modelo al que no se le dio material. */
export const FRASES_VACIO = /sin contenido|no se (proporcion|entreg|facilit|incluy|recibi)|no (hay|existe|tengo|recib[ií]|se encontr[oó]|me (diste|dieron|proporcion)) (ning[uú]n|alg[uú]n|una? |el |la |contenido|informaci|noticia|texto|dato)|contenido (no )?(disponible|proporcionado|entregado)|no disponible|sin (noticia|informaci[oó]n|texto|datos)\b|no (puedo|es posible) (generar|escribir|crear)|(please|por favor) (provide|proporciona|ingresa)|no content|not provided|no (news|article) (was )?(provided|given)/i;

/** Las entradas `{{vars.X}}` que aparecen en el texto crudo de una tarjeta (antes de interpolar). */
export function varsReferidas(raw: unknown): string[] {
  const j = typeof raw === "string" ? raw : (() => { try { return JSON.stringify(raw) ?? ""; } catch { return ""; } })();
  return [...new Set([...j.matchAll(/\{\{\s*vars\.([A-Za-z_]\w*)/g)].map(m => m[1]))];
}
/** Los pasos `{{steps.X…}}` que aparecen en el texto crudo de una tarjeta (la primera parte tras «steps.»). */
export function pasosReferidos(raw: unknown): string[] {
  const j = typeof raw === "string" ? raw : (() => { try { return JSON.stringify(raw) ?? ""; } catch { return ""; } })();
  return [...new Set([...j.matchAll(/\{\{\s*steps\.([A-Za-z_]\w*)/g)].map(m => m[1]))];
}
/**
 * Qué entradas VACÍAS alimentan a una tarjeta: las suyas (`{{vars.X}}` con valor vacío) más las de las tarjetas de las que lee (`previos`: clave del paso → entradas vacías que lo alimentaron).
 * Una entrada secreta o con valor nunca cuenta.
 */
export function entradasVaciasQueAlimentan(rawStep: unknown, vars: Record<string, string | null | undefined>, previos: Record<string, string[]>): string[] {
  const out = new Set<string>();
  for (const v of varsReferidas(rawStep)) { const x = vars[v]; if (x === undefined || x === null || String(x).trim() === "") out.add(v); }
  for (const p of pasosReferidos(rawStep)) for (const v of previos[p] ?? []) out.add(v);
  return [...out];
}
/**
 * Guardia de DATO FALTANTE (2026-11-20, Bruno). La IA eligió «sin_nueva», el flujo siguió y cada tarjeta leyó `{{steps.seleccion.url}}`, `.tema`, `.idea`…
 * que no existían: el motor los volvía "" en silencio, el aviso dijo «Fuente: . Tema: .» y la ejecución «terminó bien». Ahora una tarjeta que lee un dato
 * de otra tarjeta y ese dato no llegó (no existe, null o texto vacío) NO corre: falla diciendo qué falta y qué sí entregó la tarjeta de origen, para
 * que el bot vea dónde se perdió y corrija el flujo. Lo que de verdad puede faltar se marca con `?`: `{{steps.x.campo?}}`.
 * Por estructura, no por palabras. Una lista u objeto vacío (`[]`, `{}`) cuenta como dato entregado.
 */
export interface Faltante { ref: string; paso: string; campo?: string; motivo: "no-corrio" | "sin-campo" | "vacio" | "otra-rama"; entrego?: string[]; /** otra-rama: por qué no se puede leer (otra rama de un «En paralelo»). */ detalle?: string }
const REF_PASO = /\{\{\s*steps\.([\p{L}\p{N}_.-]+?)(\?)?\s*\}\}/gu;
const desenvolver = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  const t = v.trim().replace(/^```\w*\s*\n?/, "").replace(/\n?```\s*$/, "");
  if (!/^[[{]/.test(t)) return v; try { return JSON.parse(t); } catch { return v; }
};
const vacio = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");
/**
 * Referencias que pueden llegar VACÍAS sin frenar la tarjeta: un campo opcional (no `required` en el catálogo) cuyo valor
 * entero es una sola referencia `{{steps.X.y}}`. Si el paso que lo produce entregó el campo vacío, la tarjeta usa su
 * valor por defecto (p. ej. «presentador» sin imagen). Solo se tolera el vacío: un campo que no existe o un paso que no
 * corrió siguen frenando. Textos con varias piezas (prompts, datos) no entran: ahí el vacío sí rompe el resultado.
 */
export function refsOpcionales(step: Record<string, unknown>, campos: Array<{ key: string; required?: boolean }>): string[] {
  const out: string[] = [];
  for (const c of campos) {
    if (c.required || c.key.includes(".")) continue;
    const v = step[c.key];
    const m = typeof v === "string" ? /^\s*\{\{\s*steps\.([\p{L}\p{N}_.-]+?)\s*\}\}\s*$/u.exec(v) : null;
    if (m) out.push(m[1]);
  }
  return out;
}
function contarRef(j: string, ref: string): number { let n = 0; for (const m of j.matchAll(REF_PASO)) if (m[1] === ref && !m[2]) n++; return n; }
/** Ids y `saveAs` de las tarjetas de un flujo (a cualquier profundidad: subpasos de ciclos y ramas). */
export function nombresDelFlujo(steps: unknown[]): Set<string> {
  const out = new Set<string>();
  const ver = (v: unknown) => {
    if (Array.isArray(v)) { v.forEach(ver); return; }
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (typeof o.id === "string" && typeof o.kind === "string") { out.add(o.id); if (typeof o.saveAs === "string" && o.saveAs) out.add(o.saveAs); }
    for (const k of Object.keys(o)) if (k !== "code" && o[k] && typeof o[k] === "object") ver(o[k]);
  };
  ver(steps);
  return out;
}
/**
 * `enFlujo` (los nombres de la plantilla): una referencia a una tarjeta que EXISTE pero no corrió es una rama no tomada
 * («si corresponden»): se lee vacía y no frena. Una tarjeta que no existe en ninguna parte sigue frenando (nombre mal escrito).
 * `bloqueadas` (2026-11-21, «En paralelo»): nombres que esta tarjeta NO puede leer aunque existan, con el motivo: los produce otra rama que corre a la vez,
 * o su rama falló con «alFallar: seguir». Frena siempre (antes de mirar si hay un valor: podría ser el de una vuelta anterior).
 */
export function datosFaltantes(rawStep: unknown, steps: Record<string, unknown>, vacioPermitido: string[] = [], enFlujo?: Set<string>, bloqueadas?: ReadonlyMap<string, string>): Faltante[] {
  const sinCodigo = rawStep && typeof rawStep === "object" ? (({ code: _c, ...r }) => r)(rawStep as Record<string, unknown>) : rawStep;
  const j = typeof sinCodigo === "string" ? sinCodigo : (() => { try { return JSON.stringify(sinCodigo) ?? ""; } catch { return ""; } })();
  const out: Faltante[] = [], vistos = new Set<string>();
  for (const m of j.matchAll(REF_PASO)) {
    if (m[2] || vistos.has(m[1])) continue; vistos.add(m[1]);
    const [paso, ...rest] = m[1].split(".");
    const opcional = vacioPermitido.includes(m[1]) && contarRef(j, m[1]) === 1;
    const motivoRama = bloqueadas?.get(paso);
    if (motivoRama) { out.push({ ref: m[1], paso, campo: rest.join(".") || undefined, motivo: "otra-rama", detalle: motivoRama }); continue; }
    if (!(paso in steps) && (opcional || enFlujo?.has(paso))) continue;   // campo opcional cuyo productor quedó en una rama que no se tomó (p. ej. efectos apagados)
    if (!(paso in steps)) { out.push({ ref: m[1], paso, campo: rest.join(".") || undefined, motivo: "no-corrio" }); continue; }
    let v: unknown = steps[paso], padre: unknown = undefined;
    for (const k of rest) { padre = desenvolver(v); v = padre && typeof padre === "object" ? (padre as Record<string, unknown>)[k] : undefined; }
    if (!vacio(v)) continue;
    if (v !== undefined && opcional) continue;   // campo opcional entregado vacío a propósito
    const claves = padre && typeof padre === "object" && !Array.isArray(padre) ? Object.keys(padre as object).slice(0, 12) : undefined;
    out.push({ ref: m[1], paso, campo: rest.join(".") || undefined, motivo: v === undefined && rest.length ? "sin-campo" : "vacio", entrego: claves });
  }
  return out;
}
/** Mensaje para la persona y para el bot (que lo recibe como error de la tarjeta y corrige el flujo). */
export function mensajeFaltantes(f: Faltante[], titulo: string): string {
  if (f.some(x => x.motivo === "otra-rama")) {
    const x = f.find(y => y.motivo === "otra-rama")!;
    return `«${titulo}» no corrió: lee {{steps.${x.ref}}}, ${x.detalle}.`;
  }
  const uno = (x: Faltante) => x.motivo === "no-corrio"
    ? `{{steps.${x.ref}}}: la tarjeta «${x.paso}» no se ejecutó antes en este camino (o no existe con ese nombre)`
    : x.motivo === "sin-campo"
      ? `{{steps.${x.ref}}}: «${x.paso}» no trae el campo «${x.campo}»${x.entrego ? ` (trajo: ${x.entrego.join(", ") || "nada"})` : ""}`
      : `{{steps.${x.ref}}}: llegó vacío`;
  return `«${titulo}» no corrió: le falta ${f.length === 1 ? "un dato" : `${f.length} datos`} de tarjetas anteriores — ${f.slice(0, 5).map(uno).join(" · ")}. Revisa la tarjeta que lo produce (o el nombre del campo) y la condición que dejó pasar el flujo; si ese dato de verdad puede faltar, escríbelo con «?»: {{steps.${f[0].ref}?}}.`;
}
/** Tarjetas que NO se frenan: las que justamente revisan si el dato está (condiciones y ciclos). */
export function revisaDatos(step: { kind?: string; op?: string }): boolean {
  return step.kind === "trigger" || (step.kind === "logic" && ["if", "switch", "filter", "each", "endEach", "wait", "approve"].includes(String(step.op)));
}
/** Todos los textos (hojas string) de un valor, a cualquier profundidad. */
export function textosDe(v: unknown, tope = 400): string[] {
  const out: string[] = [];
  const rec = (x: unknown, d: number) => {
    if (out.length >= tope || d > 8) return;
    if (typeof x === "string") out.push(x);
    else if (Array.isArray(x)) x.forEach(y => rec(y, d + 1));
    else if (x && typeof x === "object") Object.values(x as Record<string, unknown>).forEach(y => rec(y, d + 1));
  };
  rec(v, 0);
  return out;
}
export interface Veredicto { falla: boolean; entrada?: string; motivo?: string }
/**
 * ¿La tarjeta de video recibió un vacío o un rechazo? `textos` = lo que va a dibujar; `vacias` = las entradas vacías que la alimentaron.
 * Sin entradas vacías detrás nunca falla (por estructura): una noticia real con la palabra «disponible» pasa.
 */
export function veredictoVideo(textos: string[], vacias: string[]): Veredicto {
  if (!vacias.length) return { falla: false };
  const cortos = textos.map(t => t.trim()).filter(t => t.length > 0 && t.length <= 160);
  const sinTexto = textos.length > 0 && cortos.length === 0, rechazo = cortos.some(t => FRASES_VACIO.test(t));
  if (!sinTexto && !rechazo) return { falla: false };
  return { falla: true, entrada: vacias[0], motivo: `la IA no recibió contenido para el video: revisa la entrada ${vacias.map(v => `«${v}»`).join(", ")}${sinTexto ? " (los textos del video llegaron vacíos)" : ""}. El video no se generó para no publicar un texto vacío.` };
}
