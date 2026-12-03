/**
 * EDITORIAL · guion del Director, validación del host, plan por reglas y variedad.
 * Contrato: el modelo escribe un relato corrido alrededor del APORTE (gancho = promesa del aporte, cierre = lo accionable) y, por frase,
 * antetítulo, titular, visual + parámetros con datos reales y la palabra del golpe. El host solo IMPIDE cifras fuera de las fuentes y
 * planes que no se pueden dibujar; lo demás (desfase, silencios, texto cortado…) son observaciones para el juez.
 */
import { tokensDe } from "./editorialVoz";
import { cifrasEnPantalla, cifraEnFuente, corpusDe, type Angulo, type FuenteEditorial, type FuenteExtra } from "./editorialFuente";

export const VISUALES = ["dato", "medidores", "barras", "campo-puntos", "grilla", "flujo", "linea-tiempo", "comparacion", "arquitectura", "codigo", "hoja", "palabras", "sellos", "fuentes", "cita", "chip3d", "bloques3d", "captura", "generado", "cola-animada"] as const;
export type VisualId = (typeof VISUALES)[number];
export type Compo = "arriba" | "abajo" | "completa" | "flotante";
export const COMPOS: readonly Compo[] = ["arriba", "abajo", "completa", "flotante"];
export type TipoTransicion = "ficha" | "empuje" | "zoom" | "barrido";
export interface PlanEscena {
  id: string; antetitulo: string; titular: string[]; enfasis: string;
  /** Voz: palabras separadas por espacio; `texto|como_se_lee` (guion bajo = espacio) y `#` pegado a una palabra marca un golpe visual. */
  voz: string; compo?: Compo; visual: { tipo: VisualId; p: Record<string, any> };
  camara?: Array<{ golpe: number; fx: number; fy: number; z: number }>; transicion?: { tipo: TipoTransicion; dir?: "izq" | "der" | "arriba" | "abajo" };
  /** Describe el cambio observable y la fuente externa que lo documentó, si aplica. */
  demuestra?: string;
  fuenteVisual?: string;
  /** La escena muestra un resultado del laboratorio propio: el host le pone el rótulo honesto («PRUEBA LOCAL · …»). */ lab?: boolean;
}
export interface PlanEditorial { titulo: string; aporte: string; escenas: PlanEscena[]; post?: string; /** Texto propio de las redes (lo arma el host con `textosPorRed`): gancho de una línea, 2-3 líneas simples, pregunta final, hashtags. */ redes?: { gancho?: string; lineas?: string[]; pregunta?: string; hashtags?: string[] } & Partial<Record<"instagram" | "tiktok" | "threads" | "youtube" | "linkedin", { gancho?: string; lineas?: string[]; pregunta?: string; hashtags?: string[] }>> }

export const CLASE: Record<VisualId, "cifra" | "lista" | "relacion" | "objeto" | "codigo" | "texto"> = {
  dato: "cifra", medidores: "cifra", barras: "cifra", "campo-puntos": "lista", grilla: "lista", "linea-tiempo": "lista", fuentes: "lista", flujo: "relacion", "cola-animada": "relacion", arquitectura: "relacion", comparacion: "relacion",
  chip3d: "objeto", bloques3d: "objeto", captura: "objeto", generado: "objeto", hoja: "objeto", sellos: "objeto", codigo: "codigo", palabras: "texto", cita: "texto",
};
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
export function golpesNecesarios(tipo: VisualId, p: Record<string, any>): number {
  switch (tipo) {
    case "dato": case "codigo": case "cita": case "chip3d": case "captura": case "generado": return 1;
    case "barras": return Math.max(2, arr(p.filas).filter((f: any) => f?.de == null).length);
    case "campo-puntos": case "bloques3d": case "cola-animada": return 2;
    case "medidores": return Math.max(1, arr(p.medidores).length);
    case "grilla": return Math.max(1, arr(p.items).length);
    case "flujo": return Math.max(1, arr(p.nodos).length);
    case "linea-tiempo": return Math.max(1, arr(p.hitos).length);
    case "arquitectura": return Math.max(1, arr(p.capas).length);
    case "comparacion": return Math.max(1, arr(p.izq?.items).length, arr(p.der?.items).length);
    case "palabras": return Math.max(1, arr(p.cambios).length);
    case "sellos": return Math.max(1, arr(p.sellos).length);
    case "fuentes": return Math.max(1, arr(p.fuentes).length);
    case "hoja": return 2 + arr(p.marcar).length;
  }
}

/* ------------------------------ canales: paleta y tipografía derivadas de la marca ------------------------------ */
export interface TemaCanal {
  nombre: string; marcaTexto: string; serie: string;
  colores: Record<string, string>; fuentes: { titulo: string; texto: string; mono: string };
  fondo: { estilo: "puntos" | "plano" | "diagonal" }; subtitulos: "caja" | "plano" | "terminal"; grano: number; vineta: number;
  /** Enfoque propio del canal para el director (qué cuenta, con qué ejemplos y qué NO hace). */ enfoque?: string;
  /** Estructura del video propia del canal (reemplaza la de noticias en el pedido del director). */ estructura?: string;
}
export const PLANTILLAS_EDITORIALES = ["video-diario-tecnologia", "canelo-arquitectura", "bruno-taller", "software-construccion", "codigo-arcade-un-minuto"] as const;
/** El enganche se decide por id de plantilla, nunca por nombre de bot. */
export const esPlantillaEditorial = (id?: string): boolean => !!id && (PLANTILLAS_EDITORIALES as readonly string[]).includes(id);

const SANS = "Bahnschrift, 'Segoe UI', Arial, sans-serif";
export const CANALES: Record<string, TemaCanal> = {
  "video-diario-tecnologia": { nombre: "Homura", marcaTexto: "TUCANAL", serie: "TECNOLOGÍA CON EVIDENCIA", fondo: { estilo: "puntos" }, subtitulos: "caja", grano: .04, vineta: .5, fuentes: { titulo: SANS, texto: SANS, mono: "Consolas, 'Courier New', monospace" },
    colores: { bg: "#080e15", bg2: "#12303a", bgBorde: "#05090e", panel: "#0e202a", panel2: "#12303a", linea: "#2d4a53", ink: "#f1f9f5", muted: "#aac0bf", dim: "#6f8b8a", apagado: "#35545a", apagado2: "#6f8b8a", acento: "#c8ff5a", acento2: "#56e4cf", alerta: "#ff866e", ok: "#7cf0a6", papel: "#eaf3ee", tinta: "#14262c", tinta2: "#5b7a78" } },
  "canelo-arquitectura": { nombre: "Canelo", marcaTexto: "CANELO", serie: "ARQUITECTURA EN DECISIONES", fondo: { estilo: "plano" }, subtitulos: "plano", grano: .06, vineta: .58, fuentes: { titulo: "Constantia, Georgia, 'Times New Roman', serif", texto: SANS, mono: "Consolas, 'Courier New', monospace" },
    colores: { bg: "#140f0b", bg2: "#2c1d12", bgBorde: "#0b0806", panel: "#1d1510", panel2: "#2a1d14", linea: "#52392a", ink: "#fbf1e4", muted: "#d0bba3", dim: "#8a7560", apagado: "#4d3b2d", apagado2: "#9a846c", acento: "#ff9a3c", acento2: "#ffd08a", alerta: "#ff6b57", ok: "#8fd3a8", papel: "#f3e6d3", tinta: "#2a1c12", tinta2: "#8a6b4a" } },
  "bruno-taller": { nombre: "Bruno", marcaTexto: "BRUNO · TALLER", serie: "PROGRAMACIÓN EN EL TALLER", fondo: { estilo: "diagonal" }, subtitulos: "terminal", grano: .05, vineta: .55, fuentes: { titulo: "'Cascadia Code', Consolas, 'Courier New', monospace", texto: "'Segoe UI', Bahnschrift, Arial, sans-serif", mono: "'Cascadia Code', Consolas, monospace" },
    colores: { bg: "#0a0d1c", bg2: "#1a2042", bgBorde: "#05060f", panel: "#10142b", panel2: "#171d3a", linea: "#2f3a70", ink: "#eef0ff", muted: "#aab1d6", dim: "#6d76a8", apagado: "#2f3a70", apagado2: "#7f89bd", acento: "#7f9cff", acento2: "#ffd24a", alerta: "#ff6f91", ok: "#4ee0a8", papel: "#e9ecfb", tinta: "#10142b", tinta2: "#59629a" } },
  "software-construccion": { nombre: "TuCanalDev", marcaTexto: "TUCANALDEV", serie: "SOFTWARE HECHO EN CHILE", enfoque: "Software hecho en Chile mostrado por dentro: cómo se construye un producto real. NO es un canal de noticias: cada episodio explica UN patrón de construcción (aislar datos por empresa, cola sin conexión, permisos por perfil, migraciones sin tiempo caído, idempotencia en cobros, folios) con un ejemplo mínimo reproducido en laboratorio y un número medido (sin el patrón y con el patrón). Nunca muestra código ni datos del producto real: el ejemplo es genérico y ficticio. Tono de equipo que muestra su taller, sin vender ni prometer.", estructura: "ESTRUCTURA DE ESTE CANAL (construcción, no noticia): gancho con el PROBLEMA concreto que vive un sistema real (una pregunta o un contraste, en 2 s) → qué pasa si no se hace nada → el PATRÓN, dicho como se explicaría en la calle → la PRUEBA DE LABORATORIO: el ejemplo mínimo (escenas «codigo» con los fragmentos reales y escena con lab:true) y el NÚMERO medido sin y con el patrón (dato, barras o comparacion) → CUÁNDO NO USARLO → QUÉ HACER HOY, con una acción concreta. La investigación pública, si la hay, solo respalda el patrón; no es el tema. No hables de «el laboratorio dijo»: «lo probamos aquí y salió así».", fondo: { estilo: "plano" }, subtitulos: "caja", grano: .04, vineta: .52, fuentes: { titulo: SANS, texto: SANS, mono: "Consolas, 'Courier New', monospace" },
    colores: { bg: "#091115", bg2: "#172731", bgBorde: "#05080b", panel: "#0f191f", panel2: "#17242c", linea: "#2d424d", ink: "#f2f6f8", muted: "#acbbc3", dim: "#738996", apagado: "#324752", apagado2: "#738996", acento: "#35b6ff", acento2: "#f25f73", alerta: "#ff7a66", ok: "#6fe3a3", papel: "#ecf1f4", tinta: "#111f27", tinta2: "#526c7a" } },
  "codigo-arcade-un-minuto": { nombre: "Código Arcade", marcaTexto: "CÓDIGO ARCADE", serie: "VIDEOJUEGOS CON CÓDIGO", enfoque: "Videojuegos hechos con código, paso a paso y en un minuto. NO es un canal de noticias: cada episodio toma UNA idea de minijuego o mecánica, muestra el juego YA corriendo (captura real del juego que el laboratorio escribió y ejecutó) y lo construye en 3-4 pasos de código, cada uno con su fragmento REAL y su efecto visible en el juego. La voz explica qué hace cada paso y qué se ve; no lee código. Cierra con un reto («cámbiale X»). Tono lúdico y claro.", estructura: "ESTRUCTURA DE ESTE CANAL (juego, no noticia): 1) GANCHO: el juego ya corriendo (visual «captura» a pantalla completa del juego, sin código) con una frase que promete lo que se aprende; 2) LA IDEA en una frase; 3) 3-4 PASOS: cada paso es UNA escena «captura» con {\"clip\",\"desde\",\"hasta\",\"fragmento\":N} (el juego y su código real a la vez, en la ventana donde se ve el efecto de ese paso; es lo que mejor se lee, úsala para todos los pasos); «codigo» suelto solo para un fragmento que no se vea en el juego; la voz cuenta qué hace esa línea y qué se ve ahora en el juego; 4) EL JUEGO COMPLETO corriendo (captura sin código); 5) EL RETO al espectador («cámbiale X por Y y mira qué pasa») en la última escena, con el visual «captura» del juego (leyenda «Tu reto») o «grilla»; NO uses «palabras» salvo que la palabra a cambiar esté tal cual en su frase. Las capturas y el código son SIEMPRE los del material real; no inventes líneas ni números.", fondo: { estilo: "puntos" }, subtitulos: "terminal", grano: .05, vineta: .5, fuentes: { titulo: "'Cascadia Code', Consolas, 'Courier New', monospace", texto: SANS, mono: "'Cascadia Code', Consolas, monospace" },
    colores: { bg: "#120915", bg2: "#2a1731", bgBorde: "#09050b", panel: "#1b0f1f", panel2: "#26172c", linea: "#452d4d", ink: "#f6f2f8", muted: "#bdacc3", dim: "#8d7396", apagado: "#4a3252", apagado2: "#8d7396", acento: "#d86bff", acento2: "#cff25f", alerta: "#ff7a66", ok: "#6fe3a3", papel: "#f2ecf4", tinta: "#211127", tinta2: "#70527a" } },
};
const hsl = (h: number, s: number, l: number): string => { s /= 100; l /= 100; const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return "#" + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, "0")).join(""); };
function hueDe(hex: string): number { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 210; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; }
/** Paleta completa a partir del color de marca (cuando el canal no tiene una de fábrica). */
export function paletaDesdeMarca(acento: string): Record<string, string> {
  const h = hueDe(acento);
  return { bg: hsl(h, 38, 6), bg2: hsl(h, 36, 14), bgBorde: hsl(h, 40, 3), panel: hsl(h, 34, 9), panel2: hsl(h, 32, 13), linea: hsl(h, 26, 24), ink: hsl(h, 30, 96), muted: hsl(h, 16, 72), dim: hsl(h, 14, 52), apagado: hsl(h, 24, 26), apagado2: hsl(h, 14, 52), acento, acento2: hsl((h + 150) % 360, 85, 66), alerta: "#ff7a66", ok: "#6fe3a3", papel: hsl(h, 25, 94), tinta: hsl(h, 38, 11), tinta2: hsl(h, 20, 40) };
}
export function temaDeCanal(plantillaId: string, marca?: { acento?: string; nombre?: string }): TemaCanal {
  const base = CANALES[plantillaId] ?? { ...CANALES["video-diario-tecnologia"], nombre: marca?.nombre ?? "Canal", marcaTexto: (marca?.nombre ?? "CANAL").toUpperCase() };
  return marca?.acento && /^#[0-9a-f]{6}$/i.test(marca.acento) && !CANALES[plantillaId] ? { ...base, colores: paletaDesdeMarca(marca.acento) } : base;
}

/* ------------------------------ variedad ------------------------------ */
const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const EQUIVALENTES: VisualId[][] = [["medidores", "barras", "dato"], ["grilla", "flujo", "linea-tiempo"], ["flujo", "arquitectura", "comparacion"], ["chip3d", "bloques3d"], ["hoja", "sellos", "cita"]];
/** Dos videos seguidos del mismo canal no repiten la secuencia de visuales: si coincide una posición, se cambia por un equivalente de su clase. */
export function sinRepetirSecuencia(visuales: VisualId[], previa: VisualId[] | undefined, compatible: (i: number, v: VisualId) => boolean = () => true): VisualId[] {
  if (!previa?.length) return visuales;
  const out = [...visuales]; let iguales = out.filter((v, i) => v === previa[i]).length;
  for (let i = 0; i < out.length && iguales > Math.floor(out.length / 3); i++) {
    if (out[i] !== previa[i]) continue;
    const alt = EQUIVALENTES.flatMap(c => (c.includes(out[i]) ? c : [])).find(v => v !== out[i] && v !== previa[i] && compatible(i, v) && !out.includes(v));
    if (alt) { out[i] = alt; iguales--; }
  }
  return out;
}
/** Composición de plano por escena: respeta la que pidió el director y reparte el resto sin repetir tres veces seguidas. */
export function elegirCompos(escenas: Array<{ visual: { tipo: VisualId }; compo?: Compo }>, semilla: string): Compo[] {
  const out: Compo[] = [];
  escenas.forEach((e, i) => {
    if (e.compo && COMPOS.includes(e.compo)) { out.push(e.compo); return; }
    const tipo = e.visual.tipo, pref: Compo[] = CLASE[tipo] === "objeto" && (tipo === "chip3d" || tipo === "bloques3d") ? ["completa", "flotante", "arriba"] : tipo === "captura" || tipo === "generado" ? ["completa", "completa", "arriba"] : tipo === "codigo" || tipo === "cita" ? ["flotante", "abajo", "arriba"] : tipo === "campo-puntos" || tipo === "flujo" ? ["completa", "arriba", "abajo"] : tipo === "dato" ? ["completa", "abajo", "arriba"] : ["arriba", "abajo", "flotante", "completa"];
    const r = Math.floor(hash(semilla + i) * pref.length); let c = pref[r];
    for (let k = 0; k < pref.length && out.length >= 2 && out[i - 1] === c && out[i - 2] === c; k++) c = pref[(r + k + 1) % pref.length];
    if (out[i - 1] === c && i > 0) c = pref.find(x => x !== out[i - 1]) ?? c;
    out.push(c);
  });
  return out;
}
/** Transición con sentido según lo que sigue: el token de un plano se vuelve el del siguiente, o el movimiento cuenta el paso (antes → después). */
export function elegirTransiciones(escenas: PlanEscena[], semilla: string): Array<PlanEscena["transicion"]> {
  return escenas.map((e, i) => {
    if (e.transicion) return e.transicion; if (i === 0) return undefined;
    const prev = escenas[i - 1].visual.tipo, cur = e.visual.tipo, r = hash(semilla + "t" + i);
    if (i === escenas.length - 1) return { tipo: "barrido" };
    if ((prev === "barras" || prev === "medidores") && (cur === "barras" || cur === "medidores" || cur === "dato")) return { tipo: "empuje", dir: "izq" };
    if (cur === "codigo" || cur === "chip3d" || cur === "bloques3d") return { tipo: "zoom" };
    if (prev === "arquitectura" || prev === "flujo") return { tipo: r < .5 ? "ficha" : "empuje", dir: "arriba" };
    return r < .55 ? { tipo: "ficha" } : r < .8 ? { tipo: "empuje", dir: i % 2 ? "izq" : "der" } : { tipo: "zoom" };
  });
}
/** Cámara por defecto: empuje lento y paneo hacia lo que nombra la voz en cada golpe (la amplitud varía por video). */
export function camaraAuto(tipo: VisualId, n: number, semilla: string): Array<{ golpe: number; fx: number; fy: number; z: number }> {
  const amp = 1.025 + hash(semilla + tipo) * .01, k: Array<{ golpe: number; fx: number; fy: number; z: number }> = [], N = Math.max(1, n);
  const horizontal = tipo === "medidores", vertical = ["grilla", "flujo", "linea-tiempo", "arquitectura", "comparacion", "fuentes", "barras", "codigo"].includes(tipo);
  for (let i = 0; i < N; i++) { const f = N === 1 ? .5 : i / (N - 1); k.push({ golpe: i, fx: horizontal ? .3 + .4 * f : .5 + (hash(semilla + i) - .5) * .16, fy: vertical ? .34 + .32 * f : .5, z: Math.min(amp, 1.015 + (amp - 1.015) * (.55 + .45 * f)) }); }
  return k;
}

/* ------------------------------ validación del host ------------------------------ */
/** Presupuesto de narración: 40-55 s a la velocidad medida de la voz (≈2,6 palabras/s ElevenLabs). Pasarse no frena el video: pide UN recorte al director. */
export const PRESUPUESTO_PALABRAS = { min: 95, ideal: 112, max: 125 };
/** Presupuesto a la velocidad MEDIDA de la voz del canal (palabras habladas por segundo): 40 / 47 / 52 s de narración. Con el ritmo por defecto (2,4) da el de arriba. */
export const presupuestoPara = (ritmo?: number): { min: number; ideal: number; max: number } => (ritmo && ritmo > 1.5 && ritmo < 4 ? { min: Math.round(ritmo * 40), ideal: Math.round(ritmo * 47), max: Math.round(ritmo * 52) } : PRESUPUESTO_PALABRAS);
/** Palabras HABLADAS por segundo de las voces medidas (Canelo 2,59 · Bruno 2,36): la cifra «27,6» se dice «veintisiete coma seis», así que se cuenta lo que suena, no lo que se ve. */
export const RITMO_VOZ = 2.4, DURACION_OBJETIVO_VOZ = 51;
export const palabrasHabladas = (voces: string[]): number => tokensDe(voces).habla.split(/\s+/).filter(Boolean).length;
export interface ResultadoPlan { ok: boolean; errores: string[]; observaciones: string[]; /** Cosas que el director debe mejorar pero que no impiden dibujar (palabras de más, cita en inglés): se le piden UNA vez y se acepta lo que vuelva, con la observación. */ corregir?: string[] }
const EN = new Set("the of and to in is are was were for that this with as on by it its from at be or an not but they their have has had we our you your will can which when what how why than then there these those into over more most other some such only also just like because while about after before between each both any all one two".split(" "));
const ES = new Set("el la los las de del y en que es son fue para con por una un se su sus lo al como más pero sin sobre entre cuando porque también ya muy esto esta este estos estas cada todo todos solo hay no si le les me te nos".split(" "));
/** ¿Un texto de pantalla está en inglés? (cita sin traducir, rótulo en inglés): ≥ 4 palabras y más palabras comunes del inglés que del español. Código y nombres propios no cuentan: se evalúan solo las palabras de función. */
export function pareceIngles(s: string): boolean {
  const ws = s.toLowerCase().replace(/[^\p{L}\s']/gu, " ").split(/\s+/).filter(Boolean); if (ws.length < 4) return false;
  const en = ws.filter(w => EN.has(w)).length, es = ws.filter(w => ES.has(w)).length; return en >= 2 && en > es;
}
const PROHIBIDO = [/narrador\s*:/i, /\bglobo(s)?\b/i, /\bmonito(s)?\b/i];
/** Parámetros estructurales (ganancia, conteos de dibujo, índices): no son datos que se muestren, así que no se validan contra la fuente. */
const ESTRUCTURALES = new Set(["calor", "max", "decimales", "velocidad", "bloques", "resaltar", "marcar", "rot", "destacar", "clip", "marco", "codigo", "fragmento", "desde", "hasta", "inicio", "toma", "camara", "recurso", "ia"]);
function hojas(v: unknown, out: string[] = []): string[] { if (typeof v === "string") out.push(v); else if (typeof v === "number") out.push(String(v)); else if (Array.isArray(v)) v.forEach(x => hojas(x, out)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v as object)) if (!ESTRUCTURALES.has(k)) hojas(x, out); return out; }
export function textosDePantalla(e: PlanEscena): string[] {
  const p = e.visual.tipo === "codigo" ? { ...e.visual.p, lineas: [] } : e.visual.p; // el esquema de código no es una cifra de la fuente
  return [e.antetitulo, ...e.titular, ...hojas(p), ...vozVisible(e.voz)];
}
export function vozVisible(voz: string): string[] { return voz.split(/\s+/).filter(Boolean).map(w => w.replace(/#\w*/, "").split("|")[0].replace(/_/g, " ")); }
const alfanum = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/* ------------------------------ relato corrido (observaciones, nunca bloquea) ------------------------------ */
const CONECTORES = /\b(porque|entonces|pero|por eso|así que|ya que|aunque|en cambio|es decir|por lo tanto|de modo que|sin embargo|mientras|además|por tanto|de ahí|y eso|lo que|lo cual|que es)\b/i;
const VACIAS = new Set("porque entonces tambien también cuando donde aunque sobre entre desde hasta cada todo todos todas esta este estos estas ellos ellas tiene tienen puede pueden hacer hacen mismo misma otros otras siempre nunca algo alguien nadie mucho muchos mucha muchas solo sólo luego ahora antes despues después tanto tanta cuanto como cual cuales quien quienes hay son fue ser esto eso aquello pero para pues sino".split(" "));
const SIN_SUJETO = /^(?:porque|y|pero|entonces|así que|por eso|además|aunque|ya que|pues)[,]?\s+(?:se|le|les|es|son|fue|está|están|hay|va|van|puede|pueden|tiene|tienen|deja|dejan|queda|quedan|sale|salen|entra|entran|cuestan|cuesta|sirve|sirven|ocurre|pasa|pasan)\b/i;
const raiz = (w: string) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").slice(0, 6);
/* ------------------------------ limpieza del guion: marcas de formato, símbolos en la voz, números que no cuentan ------------------------------ */
/** Marcas de formato que ninguna pantalla ni subtítulo debe mostrar (comillas invertidas, negritas, tildes). */
export const sinMarcas = (s: string): string => s.replace(/[`*~]/g, "");
const SIMBOLOS_VOZ: Array<[string, string]> = [["===", "igual_a"], ["==", "igual_a"], ["!=", "distinto_de"], [">=", "mayor_o_igual_que"], ["<=", "menor_o_igual_que"], ["=>", "lleva_a"], ["->", "lleva_a"], ["→", "lleva_a"], ["&&", "y"], ["=", "igual_a"]];
const aPalabras = (x: string): string => { let t = sinMarcas(x); for (const [a, b] of SIMBOLOS_VOZ) t = t.split(a).join("_" + b + "_"); return t.replace(/_{2,}/g, "_").replace(/^_+|_+$/g, ""); };
/**
 * La voz que se dice y se subtitula: sin marcas de formato y con los símbolos dichos en palabras («version==1.38» → «version igual a 1.38»). Conserva `texto|lectura` y el golpe `#`.
 * Un token que queda vacío (una comilla suelta) se descarta.
 */
export function limpiarVoz(voz: string): string {
  return voz.split(/\s+/).filter(Boolean).map(raw => { const golpe = /#\w*/.exec(raw)?.[0] ?? "", [d, s] = raw.replace(/#\w*/, "").split("|"), d2 = aPalabras(d), s2 = s === undefined ? undefined : aPalabras(s); return (d2 ? (s2 ? `${d2}|${s2}` : d2) : "") + (d2 ? golpe : ""); }).filter(Boolean).join(" ");
}
/**
 * ¿Este «dato» NO debe contar hacia arriba? Un número de versión, un año o un nombre/identificador entra entero y tal cual (sin coma decimal);
 * solo las cantidades (porcentajes, montos, veces, unidades) cuentan. Devuelve el texto fijo a mostrar o undefined si es una cantidad.
 */
export function datoFijo(p: Record<string, any>): string | undefined {
  const pre = String(p.prefijo ?? ""), suf = String(p.sufijo ?? ""), uni = String(p.unidad ?? ""), et = String(p.etiqueta ?? ""), crudo = p.valor;
  const conUnidad = !!(suf.trim() || uni.trim() || /[$€£]/.test(pre)), versionEt = /versi[oó]n|release|\bv\d|lanzamiento|edici[oó]n|build/i.test(et + " " + uni);
  const texto = typeof crudo === "string" ? crudo.trim() : crudo == null ? "" : String(crudo);
  if (!texto || conUnidad && typeof crudo !== "string") return undefined;
  if (typeof crudo === "string" && !/^[\d.,\s]+$/.test(texto)) return pre + texto + suf;                       // GPT-4, v1.38, K8s
  if (typeof crudo === "string" && /^\d+\.\d+(\.\d+)?$/.test(texto) && !conUnidad) return pre + texto + suf;      // «1.38» llegó como texto: es una versión
  if (versionEt && !conUnidad) return pre + texto + suf;                                                           // la etiqueta dice que es una versión
  if (/^(19|20)\d{2}$/.test(texto) && !conUnidad && !/\b(por|veces|segundos?|usuarios|agentes|env[ií]os|pushes|d[oó]lares|pesos|ms|puntos|casos|nodos)\b/i.test(et)) return pre + texto + suf;   // un año
  return undefined;
}
/** «palabras»: la frase es la ORIGINAL (con la palabra a cambiar) y la palabra nueva va solo en `cambios`; el director a veces escribe «antes → después» en la frase. */
function normalizarPalabras(p: Record<string, any>): Record<string, any> {
  const frase = String(p.frase ?? ""), m = /^(.*?)\s*(?:→|->)\s*(.*)$/.exec(frase);
  if (!m) return p;
  const cambios = arr(p.cambios).length ? p.cambios : [{ de: m[1].trim().split(/\s+/).pop() ?? "", a: m[2].trim().split(/\s+/)[0] ?? "" }].filter(c => c.de && c.a);
  return { ...p, frase: m[1].trim(), cambios };
}
const limpiaProfundo = (v: unknown): unknown => typeof v === "string" ? sinMarcas(v) : Array.isArray(v) ? v.map(limpiaProfundo) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, limpiaProfundo(x)])) : v;
/** Plan sin marcas de formato en titulares y pantallas (el código del visual «codigo» se conserva), con la voz limpia y las frases de «palabras» normalizadas. No muta el original. */
export function limpiarPlan(plan: PlanEditorial): PlanEditorial {
  return { ...plan, ...(plan.titulo ? { titulo: sinMarcas(plan.titulo) } : {}), escenas: plan.escenas.map(e => {
    const base = e.visual?.tipo === "codigo" ? e.visual.p : limpiaProfundo(e.visual?.p ?? {}) as Record<string, any>, p = e.visual?.tipo === "palabras" ? normalizarPalabras(base) : base;
    return { ...e, antetitulo: sinMarcas(e.antetitulo ?? ""), titular: (e.titular ?? []).map(sinMarcas), ...(e.enfasis ? { enfasis: sinMarcas(e.enfasis) } : {}), voz: limpiarVoz(e.voz ?? ""), visual: { ...e.visual, p } };
  }) };
}
/** Observaciones de «palabras» mal armado (la palabra nueva ya está en la frase, o la que se cambia no está). */
export function palabrasMalArmado(p: Record<string, any>): string | undefined {
  const frase = String(p.frase ?? ""), ws = frase.toLowerCase().split(/\s+/).map(w => w.replace(/[.,;:!?¿¡«»"]/g, ""));
  if (/→|->/.test(frase)) return "la frase lleva una flecha: la frase es la ORIGINAL con la palabra a cambiar y la palabra nueva va solo en «cambios»";
  for (const c of arr(p.cambios)) { if (!ws.includes(String(c?.de ?? "").toLowerCase())) return `la palabra «${c?.de}» que se cambia no está en la frase`; if (ws.includes(String(c?.a ?? "").toLowerCase()) && c?.a !== c?.de) return `la palabra nueva «${c?.a}» ya está en la frase: se vería «${c?.a} → ${c?.a}»; la frase lleva la palabra ORIGINAL`; }
  return undefined;
}
/* ------------------------------ recorte y reparación que hace el HOST (el director no siempre recorta) ------------------------------ */
const palabrasDe = (e: PlanEscena): number => palabrasHabladas([e.voz]);
/**
 * Qué escena sobra cuando el guion se pasa del presupuesto: la de menor aporte según el plan. Nunca la primera (gancho), la última (cierre), la del laboratorio ni la que lleva una cifra
 * o es código; entre las candidatas, la de menos golpes y, a igualdad, la que más palabras ahorra. undefined = no hay una que se pueda quitar (quedarían menos de 6 escenas).
 */
export function propuestaRecorte(plan: PlanEditorial): number | undefined {
  if (plan.escenas.length <= 6) return undefined;
  let mejor: { i: number; puntos: number; pal: number } | undefined;
  plan.escenas.forEach((e, i) => {
    if (i === 0 || i === plan.escenas.length - 1 || e.lab) return;
    const golpes = e.voz.split(/\s+/).filter(w => w.includes("#")).length, cifra = /\d/.test(e.voz.replace(/#\w*/g, "")) || /\d/.test(JSON.stringify(e.visual.p ?? {}));
    const puntos = golpes + (cifra ? 3 : 0) + (e.visual.tipo === "codigo" ? 2 : 0), pal = palabrasDe(e);
    if (!mejor || puntos < mejor.puntos || (puntos === mejor.puntos && pal > mejor.pal)) mejor = { i, puntos, pal };
  });
  return mejor?.i;
}
/** Plan sin la escena `i` (la anterior y la siguiente quedan juntas; el empalme lo cuida el director en la vuelta siguiente o lo deja el conector de la frase). */
export const recortarEscena = (plan: PlanEditorial, i: number): PlanEditorial => ({ ...plan, escenas: plan.escenas.filter((_, k) => k !== i) });
/** Reparación determinista de «dos golpes casi seguidos»: el segundo golpe (menos de 3 palabras del anterior) se quita; el host reparte el resto en el tiempo de la escena. */
export function repararGolpes(plan: PlanEditorial): PlanEditorial {
  return { ...plan, escenas: plan.escenas.map(e => {
    const ws = e.voz.split(/\s+/).filter(Boolean); let ultimo = -10;
    const salida = ws.map((w, k) => { if (!w.includes("#")) return w; if (k - ultimo < 3) return w.replace(/#\w*/, ""); ultimo = k; return w; });
    return { ...e, voz: salida.join(" ") };
  }) };
}
/**
 * Atribuciones en la VOZ (2026-11-30, el autor escuchó «según Xataka» tres veces): la locución cuenta lo investigado como hechos propios; la fuente va en pantalla y en el texto de publicación.
 * Devuelve los fragmentos hallados (lo que SUENA). Es una observación, nunca un rechazo: vuelve al director con la indicación de reescribir.
 * Quedan fuera los sujetos protagonistas («Stanford probó siete detectores», «GPTZero rechaza usarlo»): no llevan «según», «dice que» ni «un estudio de».
 */
const NO_SUJETO = new Set("Esto Eso Aquello Todo Ello Ella Él Esta Este Ese Esa Así Entonces Pero Porque Además Y Lo La El Los Las Quien Cuando Cada".split(" "));
const VERBO_DICHO = "dice|dicen|afirma|afirman|asegura|aseguran|señala|señalan|sostiene|sostienen|cuenta|cuentan|explica|explican|reporta|reportan|informa|informan|publicó|publicaron|escribe|escriben|detalla|detallan|apunta|apuntan|advierte|advierten|indica|indican|cita|citan";
const VERBO_DATO = "estima|estiman|estimó|calcula|calculan|calculó|vio|vieron|encontró|encontraron|midió|midieron|observó|observaron|halló|hallaron|registró|registraron|reportó|informó";
export function atribucionesEnVoz(voces: string[]): string[] {
  const habla = tokensDe(voces).habla, out: string[] = [];
  const toma = (re: RegExp, filtro?: (m: string) => boolean) => { for (const m of habla.matchAll(re)) { const t = m[0].trim(); if (!filtro || filtro(t)) out.push(t); } };
  toma(/\bseg[uú]n\s+(?!(?:c[oó]mo|cu[aá]nt[oa]s?|qu[eé]|se|lo\s+que|el\s+caso|cada|tu|tus|su|sus|donde|quien|como)(?![\p{L}]))\S+(?:\s+\S+){0,2}/giu);
  toma(/\bde\s+acuerdo\s+(?:con|a)\s+\S+(?:\s+\S+){0,2}/giu);
  toma(new RegExp(String.raw`(?<![\p{L}\d])[A-ZÁÉÍÓÚÑ][\p{L}\d]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}\d]+)?\s+(?:${VERBO_DICHO})\s+que(?![\p{L}])`, "gu"), t => !NO_SUJETO.has(t.split(/\s+/)[0]));
  // «nOps estima veinte mil dólares», «Cast AI vio cinco por ciento»: un medio o empresa que solo es la FUENTE del dato (sin «que»); «Stanford probó…» y «GPTZero rechaza…» son el sujeto de la acción y no entran
  toma(new RegExp(String.raw`(?<![\p{L}\d])(?:[A-ZÁÉÍÓÚÑ][\p{L}\d]*|[a-zñ]+[A-Z][\p{L}\d]*)(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}\d]*)?\s+(?:${VERBO_DATO})(?![\p{L}])`, "gu"), t => !NO_SUJETO.has(t.split(/\s+/)[0]));
  toma(/\b(?:un|una|el|la|este|esta|ese|esa|otro|otra)\s+(?:estudio|informe|análisis|reportaje|artículo|trabajo|paper|sondeo|reporte|investigación)\s+(?:de|del|publicado|publicada|realizado|realizada|elaborado|elaborada|hecho|hecha)(?![\p{L}])[^.,;]{0,40}/giu);
  return [...new Set(out)];
}
/**
 * Fuentes de las que salió ALGÚN hecho usado en el guion (no basta con haberlas leído): una fuente adicional cuenta si su extracto comparte con el plan (voz + pantalla) una cifra,
 * un nombre propio (incluido el nombre del medio) o al menos 3 raíces de palabras. El laboratorio propio cuenta si alguna escena lo marca (`lab`). Pura.
 */
export function fuentesUsadas(plan: PlanEditorial, extras: FuenteExtra[]): FuenteExtra[] {
  const texto = plan.escenas.map(e => [...e.voz.split(/\s+/).map(w => w.replace(/#\w*/, "").replace(/_/g, " ")), ...textosDePantalla(e)].join(" ")).join(" \n "), plano = texto.toLowerCase();
  const nums = (t: string) => new Set((t.match(/\d[\d.,]*\d|\d/g) ?? []).map(n => n.replace(/[.,]/g, "")).filter(n => n.length >= 2));
  const raices = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(w => w.length >= 5 && !VACIAS.has(w)).map(raiz));
  const nPlan = nums(texto), rPlan = raices(texto);
  return extras.filter(x => {
    if (x.url?.startsWith("laboratorio://") || /^laboratorio/i.test(x.medio)) return plan.escenas.some(e => e.lab);
    const ext = x.extractos.join(" \n ");
    const nombres = [...(x.medio.match(/[\p{L}\d]{4,}/gu) ?? []), ...(ext.match(/(?<![.!?]\s)(?<!^)\b[A-Z][\p{L}\d]{3,}|\b[a-z]+[A-Z][\p{L}\d]*/gu) ?? [])];
    if ([...nums(ext)].some(n => nPlan.has(n))) return true;
    if (nombres.some(n => plano.includes(n.toLowerCase()))) return true;
    let comunes = 0; for (const r of raices(ext)) if (rPlan.has(r)) comunes++;
    return comunes >= 3;
  });
}
/**
 * Texto de publicación: el post del director (sin su línea de fuente, que el host rehace) + bloque «Fuentes:» con nombre y URL de la fuente principal y de las adicionales leídas.
 * El laboratorio propio no tiene URL pública: se nombra sin enlace. Sin duplicados por URL.
 */
export function bloqueFuentes(fuente: Pick<FuenteEditorial, "medio" | "url">, extras: FuenteExtra[]): string {
  const vistos = new Set<string>(), lineas: string[] = [];
  for (const f of [{ medio: fuente.medio, url: fuente.url }, ...extras.map(x => ({ medio: x.medio, url: x.url }))]) {
    const medio = (f.medio ?? "").trim(), url = /^https?:\/\//i.test(f.url ?? "") ? f.url!.trim() : "", clave = url || medio.toLowerCase();
    if (!medio && !url) continue; if (vistos.has(clave)) continue; vistos.add(clave);
    lineas.push(`- ${medio || url}${url && medio ? ": " + url : ""}`);
  }
  return lineas.length ? "Fuentes:\n" + lineas.join("\n") : "";
}
export function textoPublicacion(post: string | undefined, tema: string, fuente: Pick<FuenteEditorial, "medio" | "url">, extras: FuenteExtra[]): string {
  const cuerpo = (post ?? tema).split("\n").filter(l => !/^\s*fuentes?\s*:/i.test(l)).join("\n").trim() || tema, f = bloqueFuentes(fuente, extras);
  return f ? `${cuerpo}\n\n${f}` : cuerpo;
}
/** Frases de la voz (lo que SUENA), conectores y repetición de ideas. Devuelve observaciones y las peticiones de corrección con la indicación concreta. */
export function analizarRelato(voces: string[], tema = ""): { observaciones: string[]; corregir: string[]; frases: string[]; cortas: string[]; mediaPalabras: number; repetidas: string[]; atribuciones: string[] } {
  const habla = tokensDe(voces).habla, frases = habla.split(/(?<=[.?!])\s+/).map(x => x.trim()).filter(Boolean), nPal = (x: string) => x.split(/\s+/).filter(Boolean).length;
  const cortas = frases.filter(f => nPal(f) < 6), media = frases.length ? Math.round(frases.reduce((a, f) => a + nPal(f), 0) / frases.length * 10) / 10 : 0, obs: string[] = [], corregir: string[] = [];
  if (cortas.length > 1) { const m = `${cortas.length} frases sueltas de menos de 6 palabras («${cortas.slice(0, 3).join("» · «")}»): suena telegráfico; únelas con la frase anterior o siguiente mediante un conector (porque, entonces, pero, por eso) o conviértelas en una frase completa con sujeto y verbo`; obs.push(m); corregir.push(m); }
  else if (frases.length > 3 && media < 9) { const m = `las frases miden ${media} palabras de media: el relato suena entrecortado; apunta a 12-22 palabras por frase, enlazadas con conectores`; obs.push(m); corregir.push(m); }
  // frase que arranca con un conector y sigue sin sujeto («Porque se agrupan en ventanas…»: ¿qué se agrupa?): el lector no sabe de qué se habla
  const sinSujeto = frases.slice(1).filter(f => SIN_SUJETO.test(f));
  if (sinSujeto.length) { const m = `${sinSujeto.length} frase(s) arrancan con un conector y sin sujeto («${sinSujeto[0].split(/\s+/).slice(0, 6).join(" ")}…»): no se entiende de qué se habla; nombra el sujeto (qué se agrupa, qué pasa, quién) en esa frase en vez de dejarlo en la anterior`; obs.push(m); corregir.push(m); }
  const conCon = frases.filter(f => CONECTORES.test(f)).length;
  if (frases.length > 3 && conCon < Math.ceil(frases.length / 3)) { const m = `solo ${conCon} de ${frases.length} frases llevan un conector (porque, entonces, pero, por eso…): el guion se lee como lista; enlaza cada escena con la anterior`; obs.push(m); corregir.push(m); }
  if (frases.length > 9) { const m = `${frases.length} frases: cada punto final es una pausa de la voz (meta ≤ 6 silencios de 0,45 s en ~54 s); junta ideas con comas o conectores y deja el punto solo al cerrar una idea (≤ 8 frases en total)`; obs.push(m); corregir.push(m); }
  const largas = frases.filter(f => nPal(f) > 30); if (largas.length) { const m = `${largas.length} frase(s) de más de 30 palabras («${largas[0].split(/\s+/).slice(0, 8).join(" ")}…»): no se pueden decir de corrido; pártelas en dos con un conector (porque, así que, entonces) y mantén ≤ 8 frases en total quitando una idea, no juntando más`; obs.push(m); corregir.push(m); }
  // una idea no se repite en más de una escena: pares de palabras con contenido (raíz de 6 letras) que aparecen en escenas distintas
  const ignorar = new Set(tokensDe([tema]).habla.toLowerCase().split(/\s+/).filter(w => w.length > 4).map(raiz)), porEscena = voces.map(v => { const ws = tokensDe([v]).habla.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(w => w.length >= 5 && !VACIAS.has(w)).map(raiz), out = new Set<string>(); for (let i = 0; i + 1 < ws.length; i++) if (!(ignorar.has(ws[i]) && ignorar.has(ws[i + 1]))) out.add(ws[i] + " " + ws[i + 1]); return out; });
  const vistas = new Map<string, number[]>(); porEscena.forEach((set, i) => set.forEach(b => vistas.set(b, [...(vistas.get(b) ?? []), i + 1])));
  const repetidasTodas = [...vistas.entries()].filter(([, es]) => es.length >= 2), repetidas = repetidasTodas.map(([b, es]) => `«${b}» en las escenas ${es.join(", ")}`);
  if (repetidasTodas.some(([, es]) => es.length >= 3) || repetidasTodas.length >= 3) { const m = `una misma idea se repite en varias escenas (${repetidas.slice(0, 3).join("; ")}): cada idea se dice UNA vez; reemplaza la repetición por el siguiente punto del aporte o quita esa escena`; obs.push(m); corregir.push(m); }
  const atribuciones = atribucionesEnVoz(voces);
  if (atribuciones.length) { const m = `${atribuciones.length} atribución(es) en la voz («${atribuciones.slice(0, 3).join("» · «")}»): atribuye las pruebas y anuncios con un sujeto concreto y evita repetir en cada escena «según X», «de acuerdo con», «X dice que» ni «un estudio de»; reescribe cada una como acción de quien produjo el dato («nOps estimó el costo en veinte mil dólares»). Solo se queda si el sujeto ES el protagonista del hecho («Stanford probó siete detectores»)`; obs.push(m); corregir.push(m); }
  return { observaciones: obs, corregir, frases, cortas, mediaPalabras: media, repetidas, atribuciones };
}
export function validarPlan(plan: PlanEditorial, f: FuenteEditorial, extras: FuenteExtra[], angulo?: Angulo, ritmoVoz?: number): ResultadoPlan {
  const PRES = presupuestoPara(ritmoVoz);
  const errores: string[] = [], obs: string[] = [], corregir: string[] = [], corpus = corpusDe(f, extras, angulo);
  if (!plan || !Array.isArray(plan.escenas) || plan.escenas.length < 6 || plan.escenas.length > 13) return { ok: false, errores: ["el plan necesita entre 6 y 13 escenas"], observaciones: [] };
  const ultima = plan.escenas.at(-1)?.voz ?? "";
  if (/\b(?:m[ií]delo|compru[eé]balo|pru[eé]balo)\s+t[uú]\b|\b(?:yo\s+)?no\s+(?:lo\s+)?(?:he|hemos)\s+(?:probado|medido)\b/i.test(ultima.replace(/#/g, ""))) {
    const aviso = "El cierre deja al público la verificación. Cierra con el resultado de la prueba, con el alcance de la fuente o con la medición específica que no se encontró.";
    obs.push(aviso); corregir.push(aviso);
  }
  const ids = new Set<string>();
  plan.escenas.forEach((e, i) => {
    const n = `escena ${i + 1}`;
    if (!e.id || ids.has(e.id)) errores.push(`${n}: id vacío o repetido`); ids.add(e.id);
    if (!VISUALES.includes(e.visual?.tipo)) { errores.push(`${n}: visual «${e.visual?.tipo}» no existe`); return; }
    if (e.visual.tipo === "cola-animada") {
      for (const campo of ["entrada", "proceso", "salida"]) {
        const etiqueta = e.visual.p?.[campo];
        if (typeof etiqueta !== "string" || !etiqueta.trim() || etiqueta.length > 24) errores.push(`${n}: la cola animada necesita «${campo}» de hasta 24 caracteres.`);
      }
    }
    if (!e.voz?.trim()) errores.push(`${n}: sin voz`);
    if (!Array.isArray(e.titular) || !e.titular.length || e.titular.length > 2) errores.push(`${n}: el titular lleva 1 o 2 líneas`);
    for (const t of textosDePantalla(e)) for (const re of PROHIBIDO) if (re.test(t)) errores.push(`${n}: «${t.slice(0, 40)}» no está permitido`);
    for (const cands of new Map(textosDePantalla(e).flatMap(cifrasEnPantalla).map(c => [c.join("|"), c] as const)).values()) if (!cands.some(c => cifraEnFuente(c, corpus))) errores.push(`${n}: la cifra ${cands[cands.length - 1]} no está en la fuente`);
    if (e.visual.tipo === "cita") {
      // la cita se muestra en español; `original` (opcional) es la frase literal de la fuente y es la que debe estar tal cual en ella
      const lit = String(e.visual.p.original ?? e.visual.p.texto ?? ""), mostrada = String(e.visual.p.texto ?? "");
      if (!alfanum(corpus).includes(alfanum(lit))) errores.push(`${n}: la cita (campo ${e.visual.p.original ? "original" : "texto"}) no está tal cual en la fuente`);
      else if (pareceIngles(mostrada)) { const m = `${n}: la cita sale en inglés: tradúcela al español en «texto», deja la frase literal en «original» y atribuye con «autor» y «fuente»`; obs.push(m); corregir.push(m); }
    }
    for (const t of [e.antetitulo, ...e.titular, ...hojas(e.visual.tipo === "codigo" || e.visual.tipo === "cita" ? { ...e.visual.p, lineas: [], original: "" } : e.visual.p)]) if (pareceIngles(t)) obs.push(`${n}: texto en inglés en pantalla («${t.slice(0, 40)}»): solo código y nombres propios van en inglés`);
    if (e.visual.tipo === "generado" && !String(e.visual.p.toma ?? "").trim() && !e.visual.p.recurso) obs.push(`${n}: el visual «generado» no trae «toma» (una línea con sujeto, acción, encuadre y luz): el host lo reemplaza por un panel de texto`);
    if (e.visual.tipo === "captura" && typeof e.visual.p.clip !== "string") errores.push(`${n}: el visual «captura» necesita {"clip":"juego","desde":S,"hasta":S}`);
    if (e.visual.tipo === "codigo" && !arr(e.visual.p.lineas).every((l: unknown) => typeof l === "string")) errores.push(`${n}: el código tiene que ser una lista de líneas de texto`);
    { const idx = e.voz.split(/\s+/).filter(Boolean).map((w, k) => (w.includes("#") ? k : -1)).filter(k => k >= 0), cerca = idx.slice(1).findIndex((k, j) => k - idx[j] < 3);
      if (cerca >= 0 && e.visual.tipo !== "bloques3d") { const m = `${n} (${e.id}): dos golpes casi seguidos («${vozVisible(e.voz.split(/\s+/).filter(Boolean)[idx[cerca]])[0]}» y «${vozVisible(e.voz.split(/\s+/).filter(Boolean)[idx[cerca + 1]])[0]}»): el segundo cambio tapa al primero y desfasa el golpe; deja al menos 3 palabras entre un golpe y el siguiente`; obs.push(m); corregir.push(m); } }
    if (e.visual.tipo === "chip3d" || e.visual.tipo === "bloques3d") { // un objeto 3D solo si comparte algún concepto con lo que dice la frase
      const rv = new Set(tokensDe([e.voz]).habla.toLowerCase().replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(w => w.length >= 4).map(raiz)), propios = hojas(e.visual.p).join(" ").toLowerCase().replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(w => w.length >= 4).map(raiz);
      if (!propios.some(r => rv.has(r))) { const m = `${n} (${e.id}): el visual «${e.visual.tipo}» no comparte ningún concepto con lo que dice la voz: un objeto 3D ajeno distrae; usa «palabras» o «dato» (o el visual que muestre lo que se dice), o pon en la «etiqueta» del objeto el concepto de la frase`; obs.push(m); corregir.push(m); }
    }
    if (e.visual.tipo === "palabras") { const mal = palabrasMalArmado(e.visual.p); if (mal) { const m = `${n} (${e.id}): visual «palabras»: ${mal}`; obs.push(m); corregir.push(m); } }
    const need = golpesNecesarios(e.visual.tipo, e.visual.p), have = e.voz.split(/\s+/).filter(w => w.includes("#")).length;
    if (have < need) obs.push(`${n}: ${need} golpe(s) para ${e.visual.tipo} y la voz marca ${have}; el host reparte el resto en el tiempo de la escena`);
    const enf = (e.enfasis ?? "").toLowerCase(); if (enf && !e.titular.join(" ").toLowerCase().split(/\s+/).map(x => x.replace(/[.,;:!?¿¡«»"]/g, "")).includes(enf.replace(/[.,;:!?¿¡«»"]/g, ""))) { const m = `${n} (${e.id}): el énfasis «${e.enfasis}» no está en el titular: pon en «enfasis» una palabra que aparezca tal cual en el titular y que la voz diga en el golpe clave`; obs.push(m); corregir.push(m); };
    e.titular.forEach(l => { if (l.length > 24) obs.push(`${n}: titular largo («${l}»): baja el cuerpo de letra`); });
  });
  const palabras = palabrasHabladas(plan.escenas.map(e => e.voz)), seg = palabras / (ritmoVoz && ritmoVoz > 1.5 && ritmoVoz < 4 ? ritmoVoz : RITMO_VOZ); let exceso: string | undefined;
  if (palabras > Math.round((PRES.ideal + PRES.max) / 2)) { exceso = `el guion tiene ${palabras} palabras (≈${Math.round(seg)} s) y el presupuesto es ${PRES.ideal} (tope ${PRES.max}, ≈${Math.round(PRES.max / RITMO_VOZ)} s): quita UN PUNTO COMPLETO (la idea menos útil, con sus escenas) y reescribe enlazado, con las frases que quedan completas y unidas por conectores (porque, entonces, pero, por eso); NO acortes frases ni las dejes sueltas. Conserva el aporte, la prueba de laboratorio (escena lab) y el cierre accionable${(() => { const r = propuestaRecorte(plan); return r === undefined ? "" : ` PROPUESTA CONCRETA: elimina la escena ${r + 1} («${plan.escenas[r].id}», ~${palabrasDe(plan.escenas[r])} palabras) y une la ${r} con la ${r + 2} con un empalme (porque, entonces, por eso); reescribe SOLO ese empalme.`; })()}`; obs.push(exceso); corregir.push(exceso); }
  else if (palabras < PRES.min) obs.push(`la narración dura unos ${Math.round(seg)} s (${palabras} palabras): se queda corta (40-55 s)`);
  const rel = analizarRelato(plan.escenas.map(e => e.voz), plan.titulo ?? ""); obs.push(...rel.observaciones); corregir.push(...rel.corregir);
  plan.escenas.forEach((e, i) => { // un golpe en las primeras palabras de la escena cae mientras el plano aún está entrando: el cambio no se ve
    if (i === 0 || !e.voz) return; const ws = e.voz.split(/\s+/).filter(Boolean), k = ws.findIndex(w => w.includes("#"));
    if (k >= 0 && k < 3) { const m = `escena ${i + 1} (${e.id}): el primer golpe cae en la palabra ${k + 1} («${vozVisible(ws[k])[0]}»), cuando el plano aún está entrando y el cambio no se ve: marca el primer golpe a partir de la 4.ª palabra de la escena`; obs.push(m); corregir.push(m); }
  });
  if (new Set(plan.escenas.map(e => e.visual.tipo)).size < Math.min(5, plan.escenas.length - 2)) obs.push("pocos tipos de visual distintos: el video se vería plano");
  return { ok: errores.length === 0, errores, observaciones: obs, ...(corregir.length ? { corregir } : {}) };
}

/* ------------------------------ catálogo para el prompt del director ------------------------------ */
export const CATALOGO_VISUALES = `
dato        {"valor":N,"decimales":0,"prefijo":"","sufijo":"%","unidad":"…","etiqueta":"frase corta"}   1 golpe · una CANTIDAD grande que cuenta hasta su valor (porcentajes, montos, veces, unidades); un número de versión, un año o un nombre (1.38, 2023, GPT-4) NO va aquí: va en el titular o en «hoja» (prefijo+sufijo de ≤ 2 caracteres; la unidad y la moneda van en «unidad»)
medidores   {"medidores":[{"nombre":"…","valor":N,"max":100,"unidad":"%","de":N?,"tono":"alerta"?}]}    1 golpe por medidor (máx 3)
barras      {"titulo":"…","filas":[{"etiqueta":"…","de":N?,"a":N,"unidad":"…"}],"decimales":0}      filas sin «de»: 1 golpe por fila; con «de»: 2 golpes (crece, cambia) · SOLO magnitudes con la misma unidad
campo-puntos{"grupos":[{"etiqueta":"…","n":N}],"resaltar":índice?}                                    2 golpes (nube → grupos, destaca uno) · n cuenta puntos reales (≤80)
grilla      {"items":[{"titulo":"…","detalle":"…"?}]}                                                 1 golpe por item (2-6) · una lista que se enciende
cola-animada {"entrada":"Tareas","proceso":"CPU","salida":"Completadas"}                              2 golpes · animación conceptual: llegan tareas, se acumulan, salen de una en una. Usar para espera, capacidad o cuellos de botella.
flujo       {"nodos":[{"etiqueta":"…","detalle":"…"?}]}                                               1 golpe por nodo (2-6) · pasos de un proceso con paquetes que circulan
linea-tiempo{"hitos":[{"etiqueta":"…","fecha":"…"}]}                                                  1 golpe por hito (2-5)
comparacion {"izq":{"titulo":"…","items":["…"]},"der":{"titulo":"…","items":["…"]},"marcaIzq":"ok"?}   1 golpe por fila · antes/después, mal/bien
arquitectura{"capas":[{"nombre":"…","bloques":["…"]}],"destacar":"texto de un bloque"?}               1 golpe por capa (2-4, hasta 3 bloques) · diagrama que se arma
codigo      {"titulo":"…","lineas":["…"],"resaltar":[índices]?}                                       1 golpe (empieza a tipear) · esquema marcado como tal si no es evidencia real
hoja        {"etiqueta":"…","lineas":["…"],"marcar":[índices],"sello":"…"?}                           2 + marcar golpes · documento que se escanea y se marca
palabras    {"frase":"frase ORIGINAL que contiene la palabra a cambiar, sin flechas","cambios":[{"de":"palabra de la frase","a":"palabra nueva que NO está en la frase"}]}                                     1 golpe por cambio · palabras reemplazadas
sellos      {"titulo":"…","sellos":[{"texto":"…","color":"alerta|ok|acento"}]}                          1 golpe por sello
fuentes     {"fuentes":[{"medio":"…","titulo":"…","fecha":"…"}]}                                      1 golpe por fuente
cita        {"texto":"la frase TRADUCIDA al español","original":"frase LITERAL de la fuente (en su idioma)","autor":"…","fuente":"medio o rol"?,"resaltar":"palabra"?}   1 golpe · en pantalla va SOLO la traducción atribuida; «original» debe estar tal cual en la fuente (si la fuente ya está en español, omite «original»)
chip3d      {"calor":[0.3,0.9],"lectura":"texto corto","etiqueta":"…"}                                1 golpe · chip 3D que se calienta (objeto del concepto)
bloques3d   {"bloques":9,"etiqueta":"OBJETOS","puntero":"REFERENCIA"}                                 2 golpes (caen bloques a la vez, aparece el puntero) · objeto 3D`.trim();
/** Solo se ofrece cuando el laboratorio entregó capturas reales (Código Arcade). */
export const LINEA_CAPTURA = 'captura     {"clip":"juego","desde":S,"hasta":S,"fragmento":N?,"marco":"pantalla|consola"?,"leyenda":"≤ 6 palabras"?}   1 golpe · la captura REAL del juego corriendo (a tiempo con la voz, desde «desde»); con «fragmento» muestra debajo el código real de ese paso';

/** Solo se ofrece cuando HIGGSFIELD está activado y disponible: imagen o clip generado con IA (máx. 2 por video). */
export const CAMARA_GENERADA = {
  fija: "Locked-off shot; let the subject perform.",
  acercar: "Slow dolly in toward the subject.",
  alejar: "Slow dolly out to reveal the surroundings.",
  lateral: "Truck sideways in parallel with the subject; maintain its framing.",
  revelado: "Slide sideways past one near foreground object to reveal the subject.",
  arco: "Move on a short orbit around the subject, with foreground and background parallax.",
  "giro-cenital": "Start directly above the subject and add a slow roll around the optical axis.",
} as const;
export const LINEA_GENERADO = 'generado    {"toma":"UNA línea EN INGLÉS: sujeto, acción, encuadre, luz","clip":true|false,"camara"?:"fija|acercar|alejar|lateral|revelado|arco|giro-cenital"}   1 golpe · imagen generada con IA (con movimiento de cámara suave) o, con «clip»:true, un clip de 5 s; MÁXIMO 2 en todo el video';
/** Guía de toma (resumen de skills/direccion-visual.md) para escribir «toma». */
export const GUIA_TOMA = "ESCENAS «generado» (opcional, MÁXIMO 2 en todo el video: el GANCHO y UN momento clave; nunca dos seguidas): solo cuando una imagen de verdad ayude a entender o a sentir lo que dice la frase, no como adorno. «toma» es UNA línea en INGLÉS con sujeto, acción, encuadre y luz (ejemplo: \"a lone engineer at a dark control desk, close-up from the side, cold blue monitors with one warm lamp as the only accent\"). Dirección visual: un solo sujeto claro por plano; tamaño de plano = emoción (general para ubicar, medio para explicar, primer plano o detalle para el remate); contrapicado = poder, picado = fragilidad; luz motivada por algo que existe en la escena (pantalla, ventana, lámpara), contraste alto para tensión y bajo para explicar; sin texto, números, letras ni logos dentro de la imagen (el host pone los rótulos); sin personas reales ni marcas. Usa «clip»:true solo en el gancho y solo si el sujeto SE MUEVE con sentido; el resto va como imagen con cámara suave. Si pides clip elige «camara» según qué revela el plano: lateral para acompañar; revelado cuando algo despeja el cuadro; arco cuando el volumen aporta; giro-cenital con composición ya vista desde arriba; fija cuando la actuación lleva el plano. En «toma» describe la acción del sujeto. El estilo del canal (paleta) lo agrega el host.";
export function promptDirector(o: { /** Material real del laboratorio (capturas y fragmentos): ver `descripcionMaterial`. */ material?: string; conCaptura?: boolean; /** HIGGSFIELD activado y disponible: se ofrece el visual «generado». */ conGenerado?: boolean; tema: string; fuente: FuenteEditorial; extras: FuenteExtra[]; angulo: Angulo; canal: TemaCanal; previa?: VisualId[]; observaciones?: string[]; errores?: string[]; /** Palabras habladas por segundo medidas de la voz del canal. */ ritmoVoz?: number; /** Voz de cada escena del intento anterior: la corrección parte de él, no de cero. */ previo?: PlanEditorial }): { system: string; prompt: string } {
  const PRES = presupuestoPara(o.ritmoVoz);
  const system = [
    `Eres el Director de ${o.canal.nombre}. Escribes UN video vertical de 40-55 s como un RELATO CORRIDO alrededor del APORTE, no de la noticia: ${o.canal.estructura ? "en este canal no hay noticia, el protagonista es la prueba de laboratorio" : "la noticia es el pretexto"}.`,
    ...(o.canal.enfoque ? [`ENFOQUE DEL CANAL: ${o.canal.enfoque}`] : []),
    "RELATO CORRIDO (lo más importante): es una persona contándole algo a otra persona, no una lista de avisos. Frases COMPLETAS (sujeto + verbo) de 12 a 26 palabras (ninguna pasa de 30), enlazadas con conectores (porque, entonces, pero, por eso, así que, y eso significa que, aunque). Cada escena continúa la anterior: su primera frase retoma lo último que se dijo y avanza. Toda frase, salvo la primera, arranca con un conector o lo lleva dentro («Porque…», «Entonces…», «Pero…», «Por eso…», «Así que…», «Además…»), y el cierre responde la promesa del gancho con el resultado y su alcance. Varía el conector. Si hay una recomendación concreta, se puede sumar después del hallazgo. PROHIBIDO el estilo telegráfico: nada de frases sueltas de 2-5 palabras («Pregunta qué marcan.», «Un positivo solo no basta.»), nada de cadenas de puntos. Donde ibas a poner un punto, pon coma o un conector; el punto va solo al cerrar una idea: como mucho 8 frases en TODO el guion (cada punto final es una pausa de la voz y la meta es ≤ 6 silencios en ~50 s). ATRIBUCIÓN CONCRETA: distingue el experimento local, la prueba de terceros y el anuncio del proveedor. Cuenta quién hizo la prueba y en qué condiciones cuando afecte la conclusión; PROHIBIDO «según X», «de acuerdo con», «X dice/afirma/asegura que», «un estudio de…», «un informe de…» (la fuente va en el rótulo de pantalla y en el texto de publicación, no en la voz). Única excepción: cuando el sujeto ES el protagonista del hecho («Stanford probó siete detectores», «GPTZero rechaza usarlo para castigar»): eso es contenido, no cita. Las cifras salen solo de los extractos verificados. La primera vez que aparece un término técnico, explícalo con una palabra de la calle. No empieces dos frases seguidas con el mismo conector. Evita los dos puntos y las comillas dentro de la voz (también cortan la voz): no cites, cuenta el hecho con tus palabras.",
    `ELIGE MENOS PUNTOS: 3 ideas bien contadas, no 7 comprimidas. Cada idea ocupa 2-3 escenas: plantea → explica con el dato o ejemplo concreto → consecuencia. Una idea se dice UNA vez en todo el video; no repitas la misma conclusión en otra escena. El presupuesto se cumple eligiendo menos ideas desde el principio, nunca recortando frases a mitad de camino.`,
    `PRESUPUESTO DE PALABRAS: ${PRES.min}-${PRES.max} palabras de voz EN TOTAL (≈${PRES.ideal} es lo ideal; esta voz dice ≈${(o.ritmoVoz && o.ritmoVoz > 1.5 && o.ritmoVoz < 4 ? o.ritmoVoz : RITMO_VOZ).toString().replace(".", ",").slice(0, 4)} por segundo y una cifra como «27,6» suena «veintisiete coma seis»: cuenta lo que SUENA), 7-9 escenas de 12-20 palabras. No se sacan el aporte, la prueba de laboratorio (escena con lab:true) ni el cierre accionable. Cuenta las palabras antes de responder.`,
    o.canal.estructura ?? "ESTRUCTURA: gancho en 2 s que promete el aporte (una pregunta o contraste concreto) → lo que todo el mundo ya sabe en UNA frase (o se omite) → el porqué de fondo / el dato contraintuitivo → cómo funciona o cómo se comprobó, con el ejemplo CONCRETO (qué patrón exacto, qué número, qué pasó) → consecuencia práctica → cierre que entrega el resultado. Nada de relleno: si no suma, no va.",
    "VOZ: español de Chile, como se habla (no como se escribe un titular), sin «Narrador:», sin leer el título de la noticia, sin cortar palabras. Escribe cada cifra en dígitos con su lectura: `7.200|siete_mil_doscientos`. Marca con `#` pegado a la palabra donde cae cada golpe visual: `pushes#`. Cada escena trae tantos golpes como pida su visual. NO marques golpe en las 3 primeras palabras de la escena (el plano aún está entrando y el cambio no se vería): el primer golpe va a partir de la 4.ª palabra, y cada golpe debe caer en una palabra que el visual muestre o cambie en ese momento.",
    "EVIDENCIA: si el laboratorio midió la afirmación central, muestra el resultado y las condiciones en el guion y en la escena lab:true. Si es una simulación, dilo. Para una prueba ajena, identifica al equipo que la ejecutó y qué midió. Si solo hay datos del fabricante, atribúyelos al fabricante. Si no encontramos una medición comparable, comunica lo anunciado y la pregunta concreta que sigue abierta. Una instrucción como «mídelo tú» no reemplaza el resultado del episodio.",
    "DEMOSTRACIÓN VISUAL: antes de elegir el visual decide qué cambio de estado prueba o explica esta frase. Para código muestra una ejecución o su salida cuando esté disponible; para mecanismos muestra estados, causa y efecto; reserva 3D para casos donde importa el volumen, las capas o la posición. Guarda en demuestra la frase que describe el cambio visible. Si muestras una prueba o anuncio externo, escribe en fuenteVisual el nombre exacto del medio del dossier. Las ilustraciones generadas explican el concepto y se identifican como recreación.",
    "DATOS: toda cifra en pantalla debe estar en la fuente principal, en las fuentes adicionales o en el aporte. Las promesas y pruebas internas las hace su dueño como sujeto de la frase («Stanford probó…»), sin «según». No inventes cifras ni barras: compara solo magnitudes con la misma unidad.",
    "PANTALLA: antetítulo (≤30 letras, mayúsculas lo pone el host), titular de 1-2 líneas de ≤22 letras cada una y UNA palabra de énfasis (`enfasis`) que está en el titular y es la que la voz dice en el golpe clave. Elige el visual por lo que muestra: cifra → dato/medidores/barras; lista → grilla; relación o pasos → flujo/arquitectura/comparacion; tareas que se acumulan → cola-animada; objeto físico → chip3d/bloques3d; mecanismo técnico → codigo. Varía: 7-9 escenas, ≥6 tipos de visual distintos, ninguno más de 2 veces. Los textos de las tarjetas son cortos (≤ 5 palabras por ítem, detalle ≤ 7 palabras) porque se leen en un teléfono. Todo texto de pantalla va en español; solo el código y los nombres propios quedan en inglés. Las citas se muestran traducidas (campo texto) con el original en `original` y el autor/fuente atribuidos.",
    "OPCIONAL por escena: `compo` (arriba|abajo|completa|flotante), `transicion` {tipo: ficha|empuje|zoom|barrido, dir}. Si no los pones, el host los elige.",
    "Usa personajes u objetos con acción cuando ayuden a mostrar una interacción o una consecuencia. Elige una imagen o escena generada solo si el motor la ofrece. Evita el prefijo «Narrador:», escenas de relleno y créditos narrados.",
    "VISUALES (id, parámetros, golpes):\n" + CATALOGO_VISUALES + (o.conCaptura ? "\n" + LINEA_CAPTURA : "") + (o.conGenerado ? "\n" + LINEA_GENERADO + "\n" + GUIA_TOMA : ""),
    "TEXTOS PARA LAS REDES (`redes`): UNA entrada por red, cada una distinta y escrita para esa red: `redes.instagram` y `redes.tiktok` (`gancho` de UNA línea ≤ 100 letras, 1-2 `lineas` simples, `pregunta`), `redes.threads` (una idea y su pregunta, ≤ 400 letras en total), `redes.youtube` (`gancho` y 2-3 `lineas` de resumen) y `redes.linkedin` (`gancho`, 3 `lineas` y `pregunta`). Texto plano: sin comillas invertidas, negritas, listas, flechas ni diagramas, sin frases de proceso interno («no hubo prueba», «no se midió») y sin repetir el mismo gancho en dos redes. Los hashtags y las fuentes los agrega el host. Sin markdown en la voz ni en pantalla: nada de comillas invertidas ni símbolos como «==» o «->»: dilos con palabras.",
    "Responde SOLO JSON: {\"titulo\":\"…\",\"aporte\":\"…\",\"post\":\"texto del post con crédito y enlace de la fuente\",\"redes\":{\"instagram\":{\"gancho\":\"…\",\"lineas\":[\"…\"],\"pregunta\":\"…\"},\"tiktok\":{…},\"threads\":{…},\"youtube\":{…},\"linkedin\":{…}},\"escenas\":[{\"id\":\"…\",\"antetitulo\":\"…\",\"titular\":[\"…\",\"…\"],\"enfasis\":\"UNA palabra copiada TAL CUAL del titular\",\"voz\":\"…\",\"demuestra\":\"cambio observable\",\"fuenteVisual\":\"medio exacto cuando aplica\",\"visual\":{\"tipo\":\"…\",\"p\":{…}}}]}",
  ].join("\n");
  const ex = o.extras.map((e, i) => `FUENTE ADICIONAL ${i + 1}: ${e.medio} (${e.url}) · ${e.tipoEvidencia ?? "fuente disponible"}\n${e.extractos.map(x => "- " + x).join("\n")}`).join("\n");
  const prompt = [
    `TEMA: ${o.tema}`, `CANAL: ${o.canal.nombre} (${o.canal.serie})`,
    `APORTE (tu promesa): ${o.angulo.aporte}`, o.angulo.yaSabido ? `YA LO SABE TODO EL MUNDO (una frase o nada): ${o.angulo.yaSabido}` : "",
    `PUNTOS DEL APORTE:\n${o.angulo.puntos.map((p, i) => `${i + 1}. ${p.texto} [${p.fuente}]`).join("\n")}`,
    `FUENTE PRINCIPAL: ${o.fuente.medio ?? ""} · ${o.fuente.autor ?? ""} · ${o.fuente.fecha ?? ""}\nCIFRAS: ${o.fuente.cifras.slice(0, 16).map(c => c.texto).join(" | ")}\nNOMBRES: ${o.fuente.nombres.slice(0, 12).join(", ")}\nCONTRASTES: ${o.fuente.contraste.slice(0, 4).join(" || ")}\n\n${o.fuente.texto.slice(0, 4500)}`,
    ex, o.material ?? "", o.previa?.length ? `SECUENCIA DE VISUALES DEL VIDEO ANTERIOR DE ESTE CANAL (no la repitas): ${o.previa.join(", ")}` : "",
    o.previo ? `TU GUION ANTERIOR (voz por escena; parte de él, conserva lo que está bien y rehaz SOLO lo que se te pide):\n${o.previo.escenas.map((e, i) => `${i + 1}. [${e.id} · ${e.visual.tipo}] ${e.voz}`).join("\n")}` : "",
    o.errores?.length ? `CORRIGE ESTO (una sola ronda; devuelve el JSON completo de nuevo):\n- ${o.errores.join("\n- ")}` : "",
  ].filter(Boolean).join("\n\n");
  return { system, prompt };
}

/* ------------------------------ plan por reglas (si el modelo director falla) ------------------------------ */
/** Visual elegido por reglas a partir de lo que dice el punto: cifra → medidor/barras/dato, lista → grilla, relación → flujo, código → codigo, cita → cita. */
export function visualPorReglas(texto: string, f: FuenteEditorial): { tipo: VisualId; p: Record<string, any> } {
  const t = texto, cifras = (t.match(/\d[\d.,]*\s*(%|×|x\b)?/g) ?? []).map(s => s.trim());
  const pct = /(\d[\d.,]*)\s*%/.exec(t), pares = /(\d[\d.,]*)\s*%?\s*(?:→|->|\ba\b|\by\b|vs\.?)\s*(\d[\d.,]*)/.exec(t);
  const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
  if (/`[^`]+`|\bgit \w+|\baws \w+|\bSELECT\b|=>|\(\)/.test(t)) return { tipo: "codigo", p: { titulo: "esquema", lineas: [(/`([^`]+)`/.exec(t)?.[1] ?? t).slice(0, 60)] } };
  if (pares && /%/.test(t)) return { tipo: "barras", p: { filas: [{ etiqueta: "Valor", de: num(pares[1]), a: num(pares[2]), unidad: "%" }] } };
  if (pct) return { tipo: "medidores", p: { medidores: [{ nombre: "Medición", valor: num(pct[1]), max: 100, unidad: "%" }] } };
  if (cifras.length >= 1 && cifras[0].length >= 2) { const m = /(\d[\d.,]*)/.exec(cifras[0])!; return { tipo: "dato", p: { valor: num(m[1]), etiqueta: t.slice(0, 90), sufijo: /×|x/.test(cifras[0]) ? "×" : "" } }; }
  const lista = t.split(/[,;]| y /).map(s => s.trim()).filter(s => s.length > 3 && s.length < 48);
  if (lista.length >= 3) return { tipo: "grilla", p: { items: lista.slice(0, 5).map(s => ({ titulo: s })) } };
  if (/→|->| luego | después | entonces |paso/.test(t)) return { tipo: "flujo", p: { nodos: t.split(/→|->|, luego |, después /).map(s => ({ etiqueta: s.trim().slice(0, 28) })).filter(n => n.etiqueta).slice(0, 4) } };
  if (/ vs\.? |\bfrente a\b|\ben cambio\b/.test(t)) { const [a, b] = t.split(/ vs\.? |\bfrente a\b|\ben cambio\b/); return { tipo: "comparacion", p: { izq: { titulo: "Antes", items: [a.trim().slice(0, 60)] }, der: { titulo: "Ahora", items: [(b ?? "").trim().slice(0, 60)] } } }; }
  const cita = f.texto.split(/(?<=[.!?])\s+/).find(s => s.length > 40 && s.length < 200 && !pareceIngles(s) && t.toLowerCase().includes(s.slice(0, 20).toLowerCase()));
  if (cita) return { tipo: "cita", p: { texto: cita, autor: f.autor ?? f.medio ?? "" } };
  return { tipo: "palabras", p: { frase: t.slice(0, 80), cambios: [] } };
}
const corto = (s: string, n: number) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(" ", n)).replace(/[,;:]$/, ""));
export function planPorReglas(o: { tema: string; fuente: FuenteEditorial; angulo: Angulo }): PlanEditorial {
  const esc: PlanEscena[] = [], base = (id: string, ant: string, voz: string, fuenteTxt: string): PlanEscena => {
    const v = visualPorReglas(fuenteTxt, o.fuente), pal = voz.split(" "), enf = pal.filter(w => w.length > 4).at(-1) ?? pal.at(-1) ?? "";
    const n = golpesNecesarios(v.tipo, v.p), marcadas = pal.map((w, i) => (i >= pal.length - 2 - n && i < pal.length - 2 ? w + "#" : w)).join(" ");
    return { id, antetitulo: ant, titular: [corto(fuenteTxt, 22), ""].filter(Boolean).slice(0, 1), enfasis: enf.replace(/[.,;:]/g, ""), voz: marcadas, visual: v };
  };
  esc.push(base("gancho", "El aporte", o.angulo.aporte.replace(/^Después de este video /i, "Hoy "), o.angulo.aporte));
  o.angulo.puntos.forEach((p, i) => esc.push(base("punto" + (i + 1), p.tipo === "como" ? "Cómo se hace" : p.tipo === "consecuencia" ? "Qué te cambia" : "Lo que no se cuenta", p.texto, p.texto)));
  esc.push(base("cierre", "Para llevar", o.angulo.puntos.at(-1)?.texto ?? o.angulo.aporte, o.angulo.puntos.at(-1)?.texto ?? o.angulo.aporte));
  return { titulo: o.tema, aporte: o.angulo.aporte, escenas: esc, post: `${o.tema}\nFuente: ${o.fuente.medio ?? ""} ${o.fuente.url ?? ""}` };
}
