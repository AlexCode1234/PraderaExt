/**
 * EDITORIAL · lectura profunda de la fuente y paso «ángulo».
 * El host extrae del artículo lo verificable (cifras con unidad, nombres, fecha, autor, contraste) y decide, con datos de MÁS de una fuente,
 * qué aporta el video que el espectador no sabía. Toda cifra que luego llegue a pantalla se valida contra este corpus.
 * Lo que se impide: cifras fuera de la fuente y código que no corre. Todo lo demás son observaciones.
 */
export interface Cifra { texto: string; valor: number; unidad: string; contexto: string }
export type EvidenciaFuente = "prueba-terceros" | "prueba-fabricante" | "anuncio" | "documentacion";
const tiposEvidencia: readonly EvidenciaFuente[] = ["prueba-terceros", "prueba-fabricante", "anuncio", "documentacion"];
export interface FuenteExtra { medio: string; url: string; fecha?: string; autor?: string; tipoEvidencia?: EvidenciaFuente; /** Frases literales o datos medidos que se leyeron de esa fuente. */ extractos: string[] }
export interface FuenteEditorial {
  titulo: string; medio?: string; autor?: string; fecha?: string; url?: string; texto: string;
  cifras: Cifra[]; nombres: string[]; /** Frases que contrastan (pero, sin embargo, en cambio, rejected…): material de contexto. */ contraste: string[];
}
export interface PuntoAporte { texto: string; fuente: string; /** Frase o cifra literal de la fuente que respalda el punto. */ cita?: string; tipo?: "porque" | "contraintuitivo" | "consecuencia" | "como" | "error" | "comparacion" }
export interface Angulo {
  /** «Después de este video sabrás/podrás…». */ aporte: string;
  /** Lo que ya sabe todo el mundo: una frase o se omite. */ yaSabido?: string;
  puntos: PuntoAporte[]; sinAngulo?: boolean; motivo?: string; temaAlternativo?: string;
}

const MESES: Record<string, string> = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
  enero: "01", febrero: "02", marzo: "03", abril: "04", mayo: "05", junio: "06", julio: "07", agosto: "08", septiembre: "09", octubre: "10", noviembre: "11", diciembre: "12" };

/** El texto de una ejecución llega escapado (`\n` literal) o con comillas tipográficas rotas: se normaliza sin tocar el contenido. */
export function normalizarTexto(s: string): string {
  return s.replace(/\\+n/g, "\n").replace(/\\"/g, '"').replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Valores que un token numérico puede tener leído en inglés (7,200 · 0.69) o en español (7.200 · 0,69). */
export function valoresDe(tok: string): number[] {
  const t = tok.replace(/[^\d.,]/g, "").replace(/[.,]+$/, ""); if (!t) return [];
  const out = new Set<number>(), n = (x: string) => { const v = Number(x); if (Number.isFinite(v)) out.add(v); };
  n(t.replace(/,/g, ""));                        // en: 7,200 → 7200 · 0.69
  n(t.replace(/\./g, "").replace(",", "."));     // es: 7.200 → 7200 · 0,69
  n(t.replace(",", "."));                        // coma decimal sin miles
  return [...out];
}
const NUM = /\d[\d.,]*\d|\d/g;
export function numerosDe(texto: string): number[] { return (texto.match(NUM) ?? []).flatMap(valoresDe); }

const UNIDAD = /^\s*(%|por ciento|percent|per cent|x\b|×|times|veces|ms\b|s\b|seconds?|segundos?|minutes?|minutos?|hours?|horas?|days?|d[ií]as?|years?|a[ñn]os?|billion|million|mil millones|millones|thousand|writes?|pushes|pushes per second|requests?|agents?|GPUs?|GB|TB|MB|USD|dollars?|d[oó]lares)/i;
export function extraerCifras(texto: string): Cifra[] {
  const out: Cifra[] = []; let m: RegExpExecArray | null; const re = new RegExp(NUM.source, "g");
  while ((m = re.exec(texto))) {
    const tok = m[0], ini = m.index, pre = texto.slice(Math.max(0, ini - 1), ini), resto = texto.slice(ini + tok.length, ini + tok.length + 32), u = UNIDAD.exec(resto)?.[1] ?? (pre === "$" ? "USD" : "");
    if (!u && tok.length < 3) continue; // números sueltos de uno o dos dígitos sin unidad no son datos
    const v = valoresDe(tok)[0]; if (v === undefined) continue;
    out.push({ texto: (pre === "$" ? "$" : "") + tok + (u ? " " + u.trim() : ""), valor: v, unidad: u.trim(), contexto: texto.slice(Math.max(0, ini - 70), ini + tok.length + 60).replace(/\s+/g, " ").trim() });
  }
  return out;
}

export function leerFuente(texto: string, meta: { titulo?: string; medio?: string; url?: string; autor?: string; fecha?: string } = {}): FuenteEditorial {
  const t = normalizarTexto(texto), lineas = t.split("\n").map(l => l.trim()).filter(Boolean);
  let autor = meta.autor, fecha = meta.fecha;
  for (const l of lineas.slice(0, 8)) {
    if (!fecha) { const d = /\b(january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(l) ?? /\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})/i.exec(l); if (d) { const [a, b, c] = [d[1], d[2], d[3]], mes = MESES[(isNaN(Number(a)) ? a : b).toLowerCase()], dia = isNaN(Number(a)) ? b : a; fecha = `${c}-${mes}-${dia.padStart(2, "0")}`; } }
    if (!autor && l.length < 90 && !/\b(blog|news|noticias|team|aws|amazon|github|compute)\b/i.test(l) && l !== meta.medio && /^[A-ZÁÉÍÓÚÑ][\p{L}.'’-]+(\s+[A-ZÁÉÍÓÚÑ][\p{L}.'’-]+){1,3}(\s*(&|y|and)\s*[A-ZÁÉÍÓÚÑ][\p{L}.'’-]+(\s+[A-ZÁÉÍÓÚÑ][\p{L}.'’-]+){1,2})?$/u.test(l)) autor = l.replace(/\s*&\s*/, " y ");
  }
  const cuerpo = lineas.join(" "), frases = cuerpo.split(/(?<=[.!?])\s+/);
  const nombres = [...new Set((cuerpo.match(/\b(?:[A-Z][\p{L}0-9]+(?:\s[A-Z][\p{L}0-9]+)*|[A-Z]{2,}[0-9a-z]*)\b/gu) ?? []).filter(n => n.length > 3 && !/^(The|This|That|These|Last|Over|Today|Each|Many|Spokes also|We|Our|For|In|On|It|As|Instead|Experience|Keep|Let|Record|Support|Accept|Minimize|Customers|Amazon Elastic|Feature|One|Performance|Evaluating|Getting)$/.test(n)))].slice(0, 24);
  const contraste = frases.filter(f => /\b(but|however|instead|rejected|whereas|only|pero|sin embargo|en cambio|solo|sólo)\b/i.test(f) && f.length < 320).slice(0, 8);
  return { titulo: meta.titulo ?? lineas[0] ?? "", medio: meta.medio, autor, fecha, url: meta.url, texto: t, cifras: extraerCifras(t), nombres, contraste };
}

/** Corpus contra el que se valida lo que sale en pantalla: la fuente, las fuentes adicionales y el aporte. */
export function corpusDe(f: FuenteEditorial, extras: FuenteExtra[] = [], a?: Angulo): string {
  return [f.titulo, f.texto, ...extras.flatMap(e => e.extractos), a?.aporte ?? "", ...(a?.puntos.map(p => p.texto) ?? [])].join("\n");
}
export function cifraEnFuente(valor: number, corpus: string): boolean {
  const vs = new Set(numerosDe(corpus)); const eq = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9);
  for (const v of vs) if (eq(v, valor)) return true;
  // «0,69 mil millones» ↔ 690 millones: el corpus puede decir billion/million, el plan la escala; se acepta el mismo número sin escala o ×1000
  for (const v of vs) if (eq(v * 1000, valor) || eq(v / 1000, valor)) return true;
  return false;
}
/** Cifras que aparecen escritas en un texto de pantalla (dígitos); los enteros 0–10 sueltos (ordinales, conteos de elementos) no cuentan salvo que lleven %, × o x. */
export function cifrasEnPantalla(s: string): number[][] {
  const out: number[][] = []; const re = /\d[\d.,]*\d|\d/g; let m: RegExpExecArray | null;
  while ((m = re.exec(s))) { const vs = valoresDe(m[0]); if (!vs.length) continue; const sig = s.slice(m.index + m[0].length, m.index + m[0].length + 3), suelto = vs.every(v => v <= 10 && Number.isInteger(v)) && !/^\s*(%|×|x\b)/.test(sig); if (!suelto) out.push(vs); }
  return out;
}

/** Validación del ángulo: sin aporte real no se escribe guion con relleno. */
export function validarAngulo(a: Angulo | undefined, extras: FuenteExtra[], medioPrincipal?: string, textoPrincipal?: string): { ok: boolean; observaciones: string[] } {
  const obs: string[] = [];
  if (!a || a.sinAngulo) return { ok: false, observaciones: ["sin ángulo nuevo" + (a?.motivo ? `: ${a.motivo}` : ""), ...(a?.temaAlternativo ? [`proponer otro tema de la lista del día: ${a.temaAlternativo}`] : ["proponer otro tema de la lista del día"])] };
  if (!/(sabr[aá]s|podr[aá]s|entender[aá]s|vas a (saber|poder|entender)|ver[aá]s)/i.test(a.aporte) || a.aporte.length < 40) obs.push("el aporte no promete algo concreto («después de este video sabrás/podrás…»)");
  if (a.puntos.length < 2) obs.push("el aporte necesita 2-3 puntos accionables o sorprendentes");
  if (extras.length < 2) obs.push(`solo ${extras.length} fuente(s) adicional(es): el ángulo pide 2-4`);
  const urls = new Set(extras.map(e => e.medio.toLowerCase()).concat(extras.map(e => e.url.toLowerCase()), medioPrincipal ? [medioPrincipal.toLowerCase()] : [])); // citar el medio de la fuente principal («Xataka») es citar una fuente leída
  const sinFuente = a.puntos.filter(p => !p.fuente || (!/fuente principal|art[ií]culo/i.test(p.fuente) && ![...urls].some(u => p.fuente.toLowerCase().includes(u) || u.includes(p.fuente.toLowerCase()))));
  if (sinFuente.length) obs.push(`${sinFuente.length} punto(s) citan una fuente que no está entre las leídas`);
  if (textoPrincipal !== undefined) { const base = alnum([textoPrincipal, ...extras.flatMap(e => e.extractos)].join("\n")); const sinCita = a.puntos.filter(p => p.cita && !base.includes(alnum(p.cita).slice(0, 120))); if (sinCita.length) obs.push(`${sinCita.length} punto(s) traen una «cita» que no aparece tal cual en las fuentes leídas`); }
  const graves = obs.filter(o => /no promete|necesita/.test(o));
  return { ok: graves.length === 0, observaciones: obs };
}

export function promptAngulo(f: FuenteEditorial, extras: FuenteExtra[], tema: string, listaDelDia: string[] = [], nota?: string): { system: string; prompt: string } {
  const system = [
    "Eres el editor que decide el ÁNGULO de un video vertical de tecnología. La noticia es solo el pretexto: lo que cuenta es lo que el espectador NO sabe y le sirve.",
    "Decide (a) qué sabe ya todo el mundo de este tema (una frase, o se omite) y (b) qué no sabe: el porqué de fondo, el dato contraintuitivo, la consecuencia práctica, el «cómo se hace» con hábitos concretos, el error típico o lo que nadie comparó.",
    "Cada punto es CONCRETO y accionable: nombra el mecanismo, el patrón o la acción exacta con un ejemplo o un número, no una categoría vaga. «Muletillas y relleno» NO es un punto; «qué marca exactamente el detector, con un ejemplo, y cómo se ve en tu texto» sí lo es. Si la fuente no da el ejemplo, búscalo en las fuentes adicionales; si ninguna lo da, el punto no va.",
    "Elige 3 puntos como máximo, cada uno distinto de los otros (ninguna idea repetida con otras palabras) y contable en 2-3 frases. Si el TEMA enumera lo que la gente quiere saber, cada punto responde UNA de esas preguntas, en este orden: el porqué o mecanismo, lo concreto que se ve en un texto/sistema real (patrón o ejemplo exacto) y qué hacer HOY (una acción que el espectador pueda ejecutar, no una cita de la fuente).",
    "Usa SOLO datos presentes en la fuente principal o en las fuentes adicionales entregadas; cada punto cita de cuál viene y, cuando hay una frase o cifra literal que lo respalda, la copia en `cita`. No inventes cifras.",
    "Si la investigación no da un aporte real distinto de lo que ya cuenta todo el mundo, responde {\"sinAngulo\":true,\"motivo\":\"…\",\"temaAlternativo\":\"…\"} — no rellenes.",
    ...(nota ? [nota] : []),
    "Responde SOLO JSON: {\"aporte\":\"Después de este video sabrás/podrás …\",\"yaSabido\":\"…\",\"puntos\":[{\"texto\":\"…\",\"fuente\":\"medio de la fuente\",\"cita\":\"frase o cifra literal de esa fuente\",\"tipo\":\"porque|contraintuitivo|consecuencia|como|error|comparacion\"}]} con 2 o 3 puntos.",
  ].join("\n");
  const ex = extras.map((e, i) => `FUENTE ADICIONAL ${i + 1}: ${e.medio} (${e.url})${e.fecha ? " · " + e.fecha : ""}\n${e.extractos.map(x => "- " + x).join("\n")}`).join("\n\n");
  const prompt = `TEMA: ${tema}\n\nFUENTE PRINCIPAL: ${f.medio ?? ""} · ${f.autor ?? ""} · ${f.fecha ?? ""}\nCIFRAS: ${f.cifras.slice(0, 14).map(c => c.texto).join(" | ")}\n\n${f.texto.slice(0, 5000)}\n\n${ex}${listaDelDia.length ? `\n\nOTROS TEMAS DEL DÍA (por si no hay ángulo): ${listaDelDia.join(" · ")}` : ""}`;
  return { system, prompt };
}
/** Paso web: el modelo (con búsqueda y lectura de páginas) trae 2-4 fuentes ADICIONALES con extractos literales. El host los coteja con la página y deja la marca `verificado`. */
export function promptInvestigacion(f: FuenteEditorial, tema: string, extras: FuenteExtra[] = [], nota?: string): { system: string; prompt: string } {
  const system = [
    "Eres el investigador de un canal de tecnología. Tu trabajo: BUSCAR EN LA WEB y LEER de verdad 2-4 fuentes adicionales (distintas de la fuente principal) que den lo que el artículo principal no da: el mecanismo exacto, ejemplos concretos, cifras medidas, el porqué y qué hacer.",
    "Usa las herramientas de búsqueda y de lectura de páginas. Prefiere fuentes primarias (documentación del proveedor, estudios, papers, investigaciones con metodología) a notas que repiten la noticia. Cada fuente se LEE completa; no resumas desde el buscador.",
    "Para afirmaciones de rendimiento o capacidad, busca específicamente quién ejecutó la prueba, con qué versión, hardware o proveedor y bajo qué carga. Prioriza pruebas independientes con metodología y resultados propios; identifica mediciones del fabricante y notas que solo reproducen el anuncio. No infieras que nadie lo probó si tu búsqueda no encontró una medición comparable.",
    "De cada fuente copia 2-5 extractos LITERALES (frase tal cual está en la página, en su idioma, sin parafrasear ni juntar frases). Si la página no tiene el dato, no lo escribas. PROHIBIDO inventar cifras, nombres o URLs: solo lo que leíste.",
    ...(nota ? [nota] : []),
    "Responde SOLO JSON con un array fuentes. Cada fuente lleva medio, url, fecha, autor, tipoEvidencia (prueba-terceros, prueba-fabricante, anuncio o documentacion) y extractos literales. Para una prueba incluye extractos de la metodología y del resultado.",
  ].join("\n");
  const prompt = `TEMA: ${tema}
Lo que la gente quiere saber: ${tema}

FUENTE PRINCIPAL (ya leída; no la repitas): ${f.medio ?? ""} · ${f.url ?? ""} · «${f.titulo}»
CIFRAS DE LA PRINCIPAL: ${f.cifras.slice(0, 10).map(c => c.texto).join(" | ")}${extras.length ? `

YA TENEMOS: ${extras.map(e => `${e.medio} (${e.url})`).join(" · ")}` : ""}

${f.texto.slice(0, 2500)}`;
  return { system, prompt };
}
const alnum = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Cotejo de extractos con la página real. Observaciones, no puertas: cada extracto queda con `verificado` y el que no aparece se anota para el juez. */
export async function cotejarExtras(extras: FuenteExtra[], leer: (url: string) => Promise<string | undefined> = leerUrl): Promise<{ extras: Array<FuenteExtra & { verificado: boolean[]; paginaLeida: boolean }>; observaciones: string[] }> {
  const obs: string[] = [], out: Array<FuenteExtra & { verificado: boolean[]; paginaLeida: boolean }> = [];
  for (const e of extras) {
    let pagina: string | undefined; try { pagina = await leer(e.url); } catch { pagina = undefined; }
    const base = pagina ? alnum(pagina) : "", ver = e.extractos.map(x => !!pagina && base.includes(alnum(x).slice(0, 160)));
    if (!pagina) obs.push(`no se pudo leer ${e.url} para cotejar sus extractos: quedan sin verificar`);
    else ver.forEach((v, i) => { if (!v) obs.push(`el extracto ${i + 1} de ${e.medio} no aparece tal cual en ${e.url}: «${e.extractos[i].slice(0, 60)}…»`); });
    out.push({ ...e, verificado: ver, paginaLeida: !!pagina });
  }
  return { extras: out, observaciones: obs };
}
export async function leerUrl(url: string): Promise<string | undefined> {
  if (!/^https?:\/\//i.test(url)) return undefined; const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20_000);
  try { const r = await fetch(url, { signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; PraderaEditorial)", accept: "text/html,application/xhtml+xml,text/plain" }, redirect: "follow" }); if (!r.ok) return undefined; return (await r.text()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " "); } catch { return undefined; } finally { clearTimeout(t); }
}
/** Lee la respuesta del investigador: solo fuentes con URL http(s) y extractos de texto. */
export function extrasDeRespuesta(txt: string): FuenteExtra[] {
  const j = parsearJSON<{ fuentes?: unknown[] }>(txt); if (!j || !Array.isArray(j.fuentes)) return [];
  return j.fuentes.flatMap(x => { const o = x as Partial<FuenteExtra>; if (!o?.medio || typeof o.url !== "string" || !/^https?:\/\//i.test(o.url) || !Array.isArray(o.extractos)) return []; const ex = o.extractos.filter((e): e is string => typeof e === "string" && e.trim().length > 15).slice(0, 6); return ex.length ? [{ medio: String(o.medio), url: o.url, ...(o.fecha ? { fecha: String(o.fecha) } : {}), ...(o.autor ? { autor: String(o.autor) } : {}), ...(o.tipoEvidencia && tiposEvidencia.includes(o.tipoEvidencia) ? { tipoEvidencia: o.tipoEvidencia } : {}), extractos: ex }] : []; });
}
export function parsearJSON<T>(txt: string): T | undefined {
  const t = txt.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""), i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i < 0 || j <= i) return undefined; try { return JSON.parse(t.slice(i, j + 1)) as T; } catch { return undefined; }
}
