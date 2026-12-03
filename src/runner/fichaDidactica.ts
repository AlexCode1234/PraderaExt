import { mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { abrirRasterizador } from "./rasterizar";
import { escribirAtomico } from "./bibliotecaVideo";

/**
 * (lámina de lunita 2026-11-28: «MATCH (persona)-[:LEYO]->(libro {titulo:» / «'Duna'}) RETURN persona»): el bloque de código se partía donde el navegador
 * quería (`overflow-wrap:anywhere`), a mitad de `{…}` o `(…)`. Ahora el código nunca se corta dentro de `{…}`, `(…)`, `[…]` ni de una cadena:
 *  1. si cada línea cabe con una letra de 28 px o más, solo se reduce la letra;
 *  2. si no, cada línea se parte antes de las palabras clave (RETURN, WHERE, …) y se vuelve a probar;
 *  3. si aún no cabe, se parte en los separadores naturales fuera de paréntesis (`->`, `<-`, `-[`, `, `, espacio) y la letra baja hasta 22 px.
 * Medida: ancho útil del bloque 860 px (1080 − 2×72 de márgenes − 2×38 de relleno) y 0,6 em por carácter (Courier New, el respaldo más ancho; Consolas mide 0,55).
 */
export const ANCHO_CODIGO_PX = 860;
const EM_MONO = 0.6, LETRA_MAX = 36, LETRA_SIN_PARTIR = 28, LETRA_MIN = 22, SANGRIA = "  ";
const columnas = (px: number) => Math.floor(ANCHO_CODIGO_PX / (px * EM_MONO));
const letraPara = (largo: number) => Math.min(LETRA_MAX, Math.floor(ANCHO_CODIGO_PX / (EM_MONO * Math.max(1, largo))));
const PALABRA_CLAVE = /^(?:RETURN|WHERE|WITH|ORDER BY|GROUP BY|LIMIT|SKIP|SET|DELETE|MERGE|CREATE|UNWIND|OPTIONAL MATCH|MATCH|FROM|JOIN|LEFT JOIN|INNER JOIN|ON|VALUES|HAVING|UNION|AND|OR)\b/;
/** Posiciones donde se puede partir `linea` sin quedar dentro de (), [], {} ni de una cadena: `clave` antes de una palabra clave, si no un separador natural. */
function puntosDeCorte(linea: string): Array<{ i: number; clave: boolean }> {
  const out: Array<{ i: number; clave: boolean }> = [];
  let prof = 0, comilla = "";
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (comilla) { if (c === comilla && linea[i - 1] !== "\\") comilla = ""; continue; }
    if (c === "'" || c === '"' || c === "`") { comilla = c; continue; }
    if ("([{".includes(c)) { if (prof === 0 && c === "[" && linea[i - 1] === "-" && i > 1) out.push({ i: i - 1, clave: false }); prof++; continue; }
    if (")]}".includes(c)) { prof = Math.max(0, prof - 1); continue; }
    if (prof) continue;
    if (c === " " && PALABRA_CLAVE.test(linea.slice(i + 1))) out.push({ i, clave: true });
    else if (linea.startsWith("->", i) || linea.startsWith("<-", i)) out.push({ i, clave: false });
    else if (c === "," && linea[i + 1] === " ") out.push({ i: i + 1, clave: false });
    else if (c === " ") out.push({ i, clave: false });
  }
  return out.filter((p, k, a) => p.i > 0 && a.findIndex(q => q.i === p.i) === k);
}
function cortarEn(linea: string, cortes: number[]): string[] {
  const partes: string[] = []; let desde = 0;
  for (const c of cortes) { partes.push(linea.slice(desde, c)); desde = c; }
  partes.push(linea.slice(desde));
  return partes.map((p, k) => (k ? SANGRIA + p.trim() : p.trimEnd())).filter(p => p.trim());
}
/** Parte una línea de código en trozos de hasta `cols` columnas cortando solo fuera de paréntesis y de cadenas (un trozo indivisible que no cabe queda entero). */
export function partirLineaCodigo(linea: string, cols: number, soloClaves = false): string[] {
  if (linea.length <= cols) return [linea];
  const puntos = puntosDeCorte(linea);
  if (soloClaves) return cortarEn(linea, puntos.filter(p => p.clave).map(p => p.i));
  const cortes: number[] = [];
  let inicio = 0, base = 0;                       // base: columnas que ya ocupa la sangría del trozo en curso
  while (linea.length - inicio + base > cols) {
    const dentro = puntos.filter(p => p.i > inicio && p.i - inicio + base <= cols);
    const elegido = dentro.at(-1) ?? puntos.find(p => p.i > inicio);
    if (!elegido) break;
    cortes.push(elegido.i); inicio = elegido.i; base = SANGRIA.length;
    while (linea[inicio] === " ") inicio++;
  }
  return cortarEn(linea, cortes);
}
/** El bloque de código de la lámina: las líneas (sin cortes dentro de paréntesis) y el cuerpo de letra que hace caber la más larga. */
export function componerCodigo(muestra: string): { lineas: string[]; letra: number; ajustar: boolean } {
  const base = muestra.split("\n").map(l => l.replace(/\s+$/, ""));
  const largo = (ls: string[]) => Math.max(1, ...ls.map(l => l.length));
  if (letraPara(largo(base)) >= LETRA_SIN_PARTIR) return { lineas: base, letra: letraPara(largo(base)), ajustar: false };
  const claves = base.flatMap(l => partirLineaCodigo(l, columnas(LETRA_SIN_PARTIR), true));
  if (letraPara(largo(claves)) >= LETRA_SIN_PARTIR) return { lineas: claves, letra: letraPara(largo(claves)), ajustar: false };
  const finas = claves.flatMap(l => partirLineaCodigo(l, columnas(LETRA_SIN_PARTIR)));
  const letra = Math.max(LETRA_MIN, letraPara(largo(finas)));
  // un trozo indivisible que ni a 22 px cabe: último recurso, el navegador lo parte en sus espacios (nunca a mitad de palabra)
  return { lineas: finas, letra, ajustar: largo(finas) > columnas(LETRA_MIN) };
}
/** Formato FIJO de la lámina (4:5, LinkedIn e Instagram) y grilla de 72 px (márgenes laterales y alto del pie). */
export const LAMINA_ANCHO = 1080, LAMINA_ALTO = 1350, GRILLA = 72;
/** Escalas que prueba `renderizarFicha` hasta que el contenido cabe en 1080x1350. En ninguna baja un texto de 30 px reales (la lámina se ve a 390 px de ancho). */
export const ESCALAS_LAMINA = [1, .94, .88, .82, .76, .7];
const MIN_TEXTO = 30;

export interface MarcaFicha { logoPng?: Buffer | string; nombre?: string }
export interface OpcionesFicha { marca?: MarcaFicha; escala?: number; /** 0.37.11: dibuja aunque la comprobación de coherencia observe algo (la observación viaja aparte, no frena) */ sinComprobar?: boolean }
/** Lo que la comprobación de la lámina OBSERVA (el diagrama no contaría lo mismo que el código, el resultado no corresponde a la consulta): es una observación con indicación para quien arma la lámina, no un freno. */
export class ObservacionLamina extends Error { constructor(m: string) { super(m); this.name = "ObservacionLamina"; } }

/* ───────── patrón tipo Cypher: el diagrama se GENERA desde el código de la muestra ───────── */
export interface NodoPatron { var?: string; etiqueta?: string; props: { clave: string; valor: string }[] }
export interface Patron { nodos: [NodoPatron, NodoPatron]; rel: string; dir: "->" | "<-" | "-"; retorno: string[]; accesos: string[] }

const NODO = String.raw`\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_]\w*))?\s*(\{[^{}]*\})?\s*\)`;
// grupos: 1-3 nodo origen · 4 «<» · 5 tipo de relación · 6 «>» · 7-9 nodo destino
const RUTA = new RegExp(`${NODO}\\s*(<)?-\\s*\\[\\s*(?:[A-Za-z_]\\w*)?\\s*(?::\\s*([A-Za-z_]\\w*))?[^\\]]*\\]\\s*-(>)?\\s*${NODO}`);

function leerProps(txt?: string) {
  const props: NodoPatron["props"] = [];
  for (const m of (txt ?? "").matchAll(/([A-Za-z_]\w*)\s*:\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|[^,}\s][^,}]*)/g)) props.push({ clave: m[1], valor: m[2].trim() });
  return props;
}
const sinComillas = (v: string) => v.replace(/^(['"])([^]*)\1$/, "$2");

/** Parsea `(v:Etiqueta {p: 'x'})-[:REL]->(w ...)` (también `<-[:REL]-` y `-[:REL]-`). Solo un salto: con más de una relación el diagrama no sería fiel al código y devuelve undefined. */
export function parsearPatron(codigo: string): Patron | undefined {
  const m = RUTA.exec(codigo);
  if (!m || !m[5]) return undefined;
  if (/^\s*<?-\s*\[/.test(codigo.slice(m.index + m[0].length))) return undefined;
  const nodo = (v?: string, e?: string, p?: string): NodoPatron => ({ ...(v ? { var: v } : {}), ...(e ? { etiqueta: e } : {}), props: leerProps(p) });
  const ret = /\bRETURN\b([^]*?)(?=\bORDER\b|\bLIMIT\b|\bSKIP\b|$)/i.exec(codigo)?.[1] ?? "";
  return {
    nodos: [nodo(m[1], m[2], m[3]), nodo(m[7], m[8], m[9])], rel: m[5], dir: m[4] ? "<-" : m[6] ? "->" : "-",
    retorno: [...new Set(ret.match(/[A-Za-z_]\w*/g) ?? [])],
    accesos: [...ret.matchAll(/[A-Za-z_]\w*\.([A-Za-z_]\w*)/g)].map(x => x[1]),
  };
}

interface NodoVista { titulo: string; subs: string[]; incognita: boolean; instancia?: string }
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const aparece = (texto: string, t: string) => !!t.trim() && new RegExp(`(?<![\\p{L}\\p{N}_])${norm(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u").test(norm(texto));
/** «libro: Duna» → «Duna»: el texto del modelo sin el prefijo de etiqueta. */
const limpiarInstancia = (t?: string) => t?.replace(/^[A-Za-zÁÉÍÓÚÑáéíóúñ_]+\s*:\s*/, "").trim() || undefined;

/**
 * Vista de los nodos tal como están en el código. El nodo cuya variable va en RETURN es la incógnita («persona ?»); el que trae propiedades las muestra («libro» + «titulo: 'Duna'»).
 * `instancia` = el dato concreto de ese nodo: la propiedad fija del patrón o, si no hay, lo que el modelo dio como origen/destino (según quién es el origen de la relación).
 */
function vistaNodos(p: Patron, origen?: string, destino?: string): [NodoVista, NodoVista] {
  const idxOrigen = p.dir === "<-" ? 1 : 0;
  const vista = (n: NodoPatron, i: number): NodoVista => {
    const incognita = !!n.var && p.retorno.includes(n.var);
    const base = n.var ?? n.etiqueta ?? "nodo";
    const subs = [...(n.var && n.etiqueta ? [`:${n.etiqueta}`] : []), ...n.props.map(x => `${x.clave}: ${x.valor}`)];
    const delModelo = limpiarInstancia(i === idxOrigen ? origen : destino);
    const instancia = incognita ? delModelo : n.props.length ? sinComillas(n.props[0].valor) : delModelo;
    return { titulo: incognita ? `${base} ?` : base, subs, incognita, instancia };
  };
  return [vista(p.nodos[0], 0), vista(p.nodos[1], 1)];
}

/**
 * Coherencia entre el RETURN y el «Resultado» (regla verificable):
 *  1. «Lo devuelto» = variable/etiqueta de cada nodo del RETURN, propiedades accedidas (`persona.nombre`) y su dato concreto (el origen/destino que da el modelo para ese nodo).
 *  2. El resultado debe nombrar al menos uno de esos términos (palabra completa, sin tildes ni mayúsculas).
 *  3. Si solo nombra datos de entrada (propiedad fija del patrón o dato del nodo que NO se devuelve) es incoherente y se rechaza.
 * Sin RETURN (otro lenguaje o CREATE/DELETE) no hay qué contrastar y no se valida.
 */
export function validarCoherencia(p: Patron, vistas: [NodoVista, NodoVista], resultado: string): void {
  if (!vistas.some(v => v.incognita)) return;
  const devuelto = p.nodos.flatMap((n, i) => vistas[i].incognita ? [n.var, n.etiqueta, vistas[i].instancia] : []).concat(p.accesos).filter((t): t is string => !!t);
  if (devuelto.some(t => aparece(resultado, t))) return;
  const entrada = vistas.flatMap(v => v.incognita ? [] : [v.instancia]).filter((t): t is string => !!t).find(t => aparece(resultado, t));
  const que = p.retorno.filter(r => p.nodos.some(n => n.var === r)).join(", ");
  throw new Error(`El resultado de la lámina no corresponde a la consulta: RETURN devuelve «${que}»${entrada ? ` y el resultado nombra «${entrada}», que es un dato de entrada del patrón` : " y el resultado no lo nombra"}.`);
}

/* ───────── marca dentro de la lámina ───────── */
function leerLogo(logo: Buffer | string) {
  const buf = typeof logo === "string" ? readFileSync(logo) : logo;
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error("El logo de la lámina debe ser un PNG.");
  return { buf, ancho: buf.readUInt32BE(16), alto: buf.readUInt32BE(20) };
}
/** «tucanal-sello.png» → «Tucanal» (solo si el paso no trae un nombre propio). */
export function nombreDeMarca(ruta: string) {
  const n = basename(ruta).replace(/\.[^.]+$/, "").replace(/[-_](sello|logo|marca|firma)$/i, "");
  return n ? n[0].toUpperCase() + n.slice(1) : "";
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** La entrada editorial es texto sin privilegios: la página solo contiene etiquetas generadas aquí. */
export function componerFicha(entrada: unknown, opciones: OpcionesFicha = {}): string {
  const data = typeof entrada === "string" ? JSON.parse(entrada.trim().replace(/^`{3}(?:json)?\s*|\s*`{3}$/gi, "")) : entrada;
  function crudo(nombre: string, max: number, opcional = false) {
    const valor = data?.[nombre];
    if (opcional && (valor === undefined || valor === null || valor === "")) return undefined;
    if (typeof valor !== "string" || !valor.trim() || valor.trim().length > max)
      throw new Error(`La lámina necesita «${nombre}» con entre 1 y ${max} caracteres.`);
    return valor.trim();
  }
  const tema = crudo("temaVisual", 32)!, pregunta = crudo("preguntaVisual", 75)!;
  const muestra = crudo("muestraVisual", 200)!.replace(/\s*↵\s*/g, "\n");
  const resultado = crudo("resultadoVisual", 95)!;
  const patron = parsearPatron(muestra);
  // con patrón parseable el diagrama sale del código; origen/relación/destino del modelo son opcionales (dan el dato concreto del nodo incógnita)
  const origen = crudo("origenVisual", 26, !!patron), relacion = crudo("relacionVisual", 22, !!patron), destino = crudo("destinoVisual", 26, !!patron);
  let vistas: [NodoVista, NodoVista], etiquetaRel: string, dir: Patron["dir"], contexto = crudo("contextoVisual", 110, true);
  if (patron) {
    vistas = vistaNodos(patron, origen, destino);
    etiquetaRel = patron.rel; dir = patron.dir;
    try { validarCoherencia(patron, vistas, resultado); } catch (e) { if (!opciones.sinComprobar) throw new ObservacionLamina((e as Error).message); }
    contexto ??= contextoDerivado(patron, vistas);
  } else {
    // otro lenguaje: se usa lo del modelo, pero cada pieza debe estar en el código
    for (const [n, v] of [["origenVisual", origen], ["relacionVisual", relacion], ["destinoVisual", destino]] as const)
      if (!opciones.sinComprobar && !aparece(muestra, limpiarInstancia(v) ?? v!))
        throw new ObservacionLamina(`La lámina: «${n}» («${v}») no aparece en el código de la muestra, el diagrama no contaría lo mismo que el código.`);
    vistas = [{ titulo: limpiarInstancia(origen)!, subs: [], incognita: false }, { titulo: limpiarInstancia(destino)!, subs: [], incognita: false }];
    etiquetaRel = relacion!; dir = "->";
  }
  return html({ tema, pregunta, muestra, resultado, vistas, etiquetaRel, dir, contexto, marca: opciones.marca, k: opciones.escala ?? 1 });
}

/** «Datos: Ana —LEYO→ Duna. La consulta devuelve persona.» Solo con lo que hay en la entrada; si pasa de 110 caracteres queda la frase de la consulta. */
function contextoDerivado(p: Patron, vistas: [NodoVista, NodoVista]) {
  const [o, d] = p.dir === "<-" ? [1, 0] : [0, 1];
  const dato = (i: number) => vistas[i].instancia ?? "?";
  const flecha = p.dir === "-" ? "—" : "→";
  const devuelve = p.retorno.filter(r => p.nodos.some(n => n.var === r));
  const consulta = devuelve.length ? `La consulta devuelve ${devuelve.join(", ")}.` : "";
  const completo = `Datos: ${dato(o)} —${p.rel}${flecha} ${dato(d)}. ${consulta}`.trim();
  if (completo.length <= 110) return completo;
  if (consulta) return consulta;
  throw new Error("La lámina necesita «contextoVisual» (máx. 110 caracteres): los datos de la relación son demasiado largos para derivarlo.");
}

function html(v: { tema: string; pregunta: string; muestra: string; resultado: string; vistas: [NodoVista, NodoVista]; etiquetaRel: string; dir: Patron["dir"]; contexto?: string; marca?: MarcaFicha; k: number }) {
  const k = v.k, px = (base: number, min = MIN_TEXTO) => Math.max(min, Math.round(base * k)), sp = (base: number) => Math.round(base * k);
  const nodo = (n: NodoVista) => `<div class="node${n.incognita ? " unk" : ""}"><b>${esc(n.titulo)}</b>${n.subs.map(s => `<code>${esc(s)}</code>`).join("")}</div>`;
  const lado = v.dir === "<-" ? "edge rev" : v.dir === "-" ? "edge und" : "edge";
  // el código se parte fuera de (), [], {} y cadenas (ver componerCodigo); la escala k no lo toca (el ancho lo fija el bloque, no la altura)
  const codigo = componerCodigo(v.muestra), letra = codigo.letra;
  const anchoRel = Math.min(430, Math.max(150, Math.ceil(v.etiquetaRel.length * px(34) * .62) + 28));
  let pie = "";
  if (v.marca?.logoPng) {
    const { buf, ancho, alto } = leerLogo(v.marca.logoPng);
    // lockup ancho (cara + nombre en una píldora con borde): se usa solo el avatar de la izquierda, sin el borde; logo cuadrado: centrado
    const ancha = ancho / alto > 1.6, lado0 = (ancha ? alto * .82 : Math.min(ancho, alto) * .92), x0 = ancha ? alto * .09 : (ancho - lado0) / 2, y0 = ancha ? alto * .09 : (alto - lado0) / 2, e = GRILLA / lado0;
    pie = `<footer><span class="avatar"><img alt="" src="data:image/png;base64,${buf.toString("base64")}" style="width:${(ancho * e).toFixed(1)}px;height:${(alto * e).toFixed(1)}px;left:${(-x0 * e).toFixed(1)}px;top:${(-y0 * e).toFixed(1)}px"></span>${v.marca.nombre ? `<span class="nombre">${esc(v.marca.nombre)}</span>` : ""}</footer>`;
  }
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<style>
*{box-sizing:border-box}body{margin:0;width:${LAMINA_ANCHO}px;color:#172e34;background:#f6f1e6;font:36px "Segoe UI",Arial,sans-serif}
main{width:${LAMINA_ANCHO}px;min-height:${LAMINA_ALTO}px;display:flex;flex-direction:column;padding:${GRILLA}px ${GRILLA}px ${GRILLA}px}section{break-inside:avoid}
header{display:flex;align-items:center;gap:17px;font-size:${MIN_TEXTO}px;font-weight:650;color:#126256}
header i{width:42px;height:8px;background:#168476}h1{font-size:${px(76, 52)}px;letter-spacing:-3px;line-height:1.04;margin:${sp(20)}px 0 ${sp(18)}px;overflow-wrap:anywhere}
.ctx{margin:0 0 ${sp(26)}px;font-size:${px(34)}px;line-height:1.25;font-weight:600;color:#2f4b4c;overflow-wrap:anywhere}
.graph{flex:1 1 auto;display:flex;align-items:center;justify-content:center;min-height:${sp(230)}px;max-height:${sp(430)}px;background-color:#e9e6d9;background-image:radial-gradient(#c9caba 1.8px,transparent 2px);background-size:24px 24px;border-radius:28px;padding:${sp(36)}px 28px}
.group{display:flex;align-items:center;justify-content:center;width:100%}
.node{flex:0 1 auto;max-width:38%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;padding:${sp(22)}px ${sp(30)}px;border:3px solid #214f50;border-radius:30px;background:#fdfbf3;line-height:1.1;overflow-wrap:anywhere}
.node b{font-size:${px(44, 32)}px;font-weight:700}.node code{font:600 ${px(32)}px/1.15 Consolas,monospace;color:#184e47}
.unk{background:#0f6558;color:#fff;border-color:#0f6558}.unk code{color:#d6f4ea}
.edge{flex:1 1 ${anchoRel}px;min-width:${anchoRel}px;position:relative;height:8px;margin:0 14px}
.edge .line{position:absolute;left:0;right:0;top:0;height:6px;background:#235e54}.edge .line:after{content:"";position:absolute;right:-3px;top:-8px;width:20px;height:20px;border:solid #235e54;border-width:6px 6px 0 0;transform:rotate(45deg) translate(-2px,2px)}
.edge.rev .line{transform:scaleX(-1)}.edge.und .line:after{display:none}
.edge span{position:absolute;left:0;right:0;bottom:22px;text-align:center;font:700 ${px(34)}px/1.1 Consolas,monospace;color:#184e47;overflow-wrap:anywhere}
.example{margin:${sp(26)}px 0 0;background:#152e34;border-radius:22px;color:#f6f1e6;padding:${sp(28)}px 38px ${sp(32)}px}
h2{font-size:${MIN_TEXTO}px;letter-spacing:.3px;margin:0 0 ${sp(12)}px;color:#9ee2c9}
pre{margin:0;font-family:Consolas,"Courier New",monospace;line-height:1.4;overflow-wrap:normal}
.result{border-left:8px solid #d4873f;margin-top:${sp(30)}px;padding-left:24px}.result h2{color:#385652;margin:0 0 6px}.result p{font-size:${px(44, 34)}px;font-weight:650;line-height:1.15;margin:0;overflow-wrap:anywhere}
footer{display:flex;align-items:center;gap:24px;margin-top:auto;padding-top:${sp(30)}px}.avatar{position:relative;flex:none;width:${GRILLA}px;height:${GRILLA}px;border-radius:50%;overflow:hidden;background:#152e34}.avatar img{position:absolute;max-width:none}
.nombre{font-size:38px;font-weight:700;letter-spacing:-.5px;color:#126256}
</style></head><body><main><header><i></i>${esc(v.tema)}</header><h1>${esc(v.pregunta)}</h1>${v.contexto ? `<p class="ctx">${esc(v.contexto)}</p>` : ""}
<section class="graph"><div class="group">${nodo(v.vistas[0])}<div class="${lado}"><span>${esc(v.etiquetaRel)}</span><div class="line"></div></div>${nodo(v.vistas[1])}</div></section>
<section class="example"><h2>Ejemplo</h2><pre style="font-size:${letra}px;white-space:${codigo.ajustar ? "pre-wrap" : "pre"};">${codigo.lineas.map(esc).join("\n")}</pre></section><section class="result"><h2>Resultado</h2><p>${esc(v.resultado)}</p></section>${pie}</main></body></html>`;
}

/** Siempre 1080x1350: prueba escalas decrecientes hasta que el contenido cabe; si no cabe ni con la mínima legible, falla con un mensaje claro. */
export async function renderizarFicha(entrada: unknown, archivo: string, marca?: MarcaFicha, o: { sinComprobar?: boolean } = {}) {
  const logo = marca?.logoPng ? { ...marca, logoPng: leerLogo(marca.logoPng).buf } : undefined;
  componerFicha(entrada, { marca: logo, ...o }); // valida la entrada antes de abrir el navegador
  const r = await abrirRasterizador("dibujar la lámina", "La lámina necesita Chrome o Edge para dibujar el texto.");
  try {
    for (const escala of ESCALAS_LAMINA) {
      const bytes = await r.png(componerFicha(entrada, { marca: logo, escala, ...o }), { ancho: LAMINA_ANCHO, alto: LAMINA_ALTO, selector: "main", sinSelector: "No se pudo dibujar la lámina." });
      if (Buffer.from(bytes).readUInt32BE(20) !== LAMINA_ALTO) continue;
      await mkdir(dirname(archivo), {recursive:true});
      escribirAtomico(archivo, bytes);
      return { archivo, ancho: LAMINA_ANCHO, alto: LAMINA_ALTO };
    }
    throw new Error(`La lámina no cabe en ${LAMINA_ANCHO}x${LAMINA_ALTO} ni con el tamaño mínimo legible: acorta la pregunta, el código o el resultado.`);
  } finally { await r.cerrar(); }
}
