/**
 * GUION VERAZ (ronda 7, V12 de Rin sobre el video de Homura del 2026-11-28). Validación determinista de la voz de cada escena, en el paso del guion:
 *  1. Cada escena es UNA oración completa: no empieza con un conector subordinante («porque crece la demanda de IA» colgaba de la escena anterior y creaba
 *     una causalidad que la fuente no dice) ni termina sin cierre («CXMT fabrica DRAM, memoria de trabajo para procesadores,»).
 *  2. Las cifras conservan los calificadores que traen en la investigación: «al menos un 50 %» no puede llegar a la voz como «cincuenta por ciento».
 *  3. Relato impersonal: sin primera persona («Yo veo más opciones…»).
 * Los mensajes vuelven al Director de escenas (dueño de la voz) dentro del presupuesto de la tarjeta, como cualquier otro rechazo de la sección.
 */

const SUBORDINANTES = ["porque", "ya que", "puesto que", "dado que", "pues", "aunque", "si bien", "mientras que", "cuando", "que", "lo que", "de modo que", "así que", "por lo que", "por eso", "para que", "a fin de que", "sino que", "donde", "cuyo", "cuya", "lo cual", "la cual", "el cual"];
const RE_SUBORDINANTE = new RegExp(`^[¿¡«"\\s]*(${SUBORDINANTES.map(s => s.replace(/ /g, "\\s+")).join("|")})(?![\\p{L}\\p{N}])`, "iu");
const RE_CIERRE = /[.?!…][»"”')\]]*\s*$/u;

export function oracionIncompleta(texto: string): string | undefined {
  const t = texto.trim();
  if (!t) return undefined;
  const m = RE_SUBORDINANTE.exec(t);
  if (m) return `empieza con «${m[1].toLowerCase()}»: depende de otra escena y crea una relación que la escena sola no sostiene; escribe una oración completa con su sujeto`;
  if (!RE_CIERRE.test(t)) return `termina sin cierre («…${t.slice(-24)}»): cada escena es una oración completa que acaba en punto, signo de interrogación o exclamación`;
  return undefined;
}

const RE_PRIMERA = /(?<![\p{L}])(?:yo|creo que|pienso que|me parece|opino|considero que|mi (?:conclusión|lectura|opinión|apuesta)|(?:lo|la|los|las) veo|veo (?:más|menos|que|un|una))(?![\p{L}])/iu;
export function primeraPersona(texto: string): string | undefined {
  const m = RE_PRIMERA.exec(texto);
  return m ? `usa la primera persona («${m[0]}»): el relato es impersonal; di la conclusión como un hecho sustentado o como una pregunta para quien mira` : undefined;
}

// ---------------------------------------------------------------- cifras y sus calificadores
const UNIDADES: Record<string, number> = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciséis: 16, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidós: 22, veintidos: 22, veintitrés: 23, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiséis: 26, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 };
const DECENAS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100 };
const PALABRA_NUM = `(?:${[...Object.keys(DECENAS), ...Object.keys(UNIDADES)].sort((a, b) => b.length - a.length).join("|")})(?:\\s+y\\s+(?:${Object.keys(UNIDADES).join("|")}))?`;
/** Cifra con su forma: «50 %», «50 por ciento», «cincuenta por ciento», «70», «20–30 %». */
const RE_CIFRA = new RegExp(`(?<![\\p{L}\\p{N}])(\\d+(?:[.,]\\d+)?|${PALABRA_NUM})(?![\\p{L}\\p{N}])(\\s*(?:%|por\\s+ciento))?`, "giu");
const valor = (s: string): number | undefined => {
  const t = s.toLowerCase().trim();
  if (/^\d/.test(t)) return Number(t.replace(",", "."));
  const [a, b] = t.split(/\s+y\s+/);
  const base = DECENAS[a] ?? UNIDADES[a];
  return base === undefined ? undefined : base + (b ? UNIDADES[b] ?? 0 : 0);
};
/** Lo que acota una cifra: «al menos», «hasta», «cerca de», «más de», «unos», «según», «entre»… (dentro de las 4 palabras anteriores). */
export const CALIFICADORES = ["al menos", "como mínimo", "como máximo", "hasta", "cerca de", "más de", "menos de", "unos", "unas", "alrededor de", "aproximadamente", "casi", "en torno a", "entre", "hasta un", "por lo menos", "no más de", "apenas"];
const RE_CALIFICADOR = new RegExp(`(?<![\\p{L}])(${CALIFICADORES.sort((a, b) => b.length - a.length).map(c => c.replace(/ /g, "\\s+")).join("|")})(?![\\p{L}])`, "iu");
interface Cifra { valor: number; porcentaje: boolean; antes: string; texto: string }
function cifras(texto: string): Cifra[] {
  const out: Cifra[] = [];
  for (const m of texto.matchAll(RE_CIFRA)) {
    const v = valor(m[1]); if (v === undefined || (!/^\d/.test(m[1]) && !m[2])) continue;          // un número en palabras sin «por ciento» es prosa («una», «dos»…)
    if (/^\d/.test(m[1]) && v < 10 && !m[2]) continue;                                                 // dígitos sueltos (escena 4, paso 2) no son cifras de la investigación
    const antes = texto.slice(Math.max(0, m.index! - 40), m.index!).split(/\s+/).slice(-5).join(" ");
    out.push({ valor: v, porcentaje: !!m[2], antes, texto: m[0].trim() });
  }
  return out;
}
/** Las cifras de la voz que en la investigación SIEMPRE o al menos una vez vienen acotadas («al menos 50 %») y en la voz llegan sin calificador. */
export function calificadoresPerdidos(voz: string, investigacion: string): string[] {
  const enInv = cifras(investigacion), out: string[] = [];
  for (const c of cifras(voz)) {
    const mismas = enInv.filter(x => x.valor === c.valor && x.porcentaje === c.porcentaje);
    const acotada = mismas.map(x => RE_CALIFICADOR.exec(x.antes)?.[1]).find(Boolean);
    if (!acotada || RE_CALIFICADOR.test(c.antes)) continue;
    out.push(`la cifra «${c.texto}» aparece en la investigación como «${acotada.toLowerCase()} ${c.valor}${c.porcentaje ? " %" : ""}»: conserva el calificador («${acotada.toLowerCase()}») y su base de comparación`);
  }
  return out;
}

/** Errores de la voz de UNA escena (para el validador de la sección «escenas»). */
export function erroresDeVoz(voz: string, investigacion?: string): string[] {
  return [oracionIncompleta(voz), primeraPersona(voz), ...(investigacion ? calificadoresPerdidos(voz, investigacion) : [])].filter((x): x is string => !!x);
}
