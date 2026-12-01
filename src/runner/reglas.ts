import { catalogo, compilarGuion, type Catalogo, type Compilado, type Guion } from "./guion";
import { rotuloEntero } from "./guionEditorial";

/**
 * REGLAS DE DIRECCIÓN — lo que hace que un video «dirigido» no sea cinco escenas de texto sobre fondo liso. Salen del estudio de las referencias
 * (docs/direccion-video-referencias.md) y se comprueban por código: el Director las ve en su prompt, el plan se valida contra ellas y la hoja de
 * contacto repite las medibles sobre el video ya dibujado.
 */
export const GOLPE_MIN = 2, GOLPE_MAX = 3.5, GOLPE_RAPIDO_MIN = 1.2, GOLPE_RAPIDO_MAX = 1.6;
/** Formatos que abren con contraste (no con un título quieto): antes/después, dividida, terminal que se teclea, contador, lámina, personajes… */
export const FORMATOS_GANCHO = ["campo-puntos", "simulacion", "gancho", "dato", "antes-despues", "comparador", "dividida", "terminal", "contador", "lamina", "tira-film", "tabla-barras", "problema-solucion", "imagen-fondo", "historia", "paisaje", "grafico-barras", "grafico-linea", "carrera-barras", "ventana-app", "captura", "tarjeta-codigo", "progreso", "bento", "avatar"];
/** Formatos que traen su propia imagen, personaje o pieza de prueba (no son texto sobre un fondo). */
export const FORMATOS_VISUALES = ["campo-puntos", "simulacion", "capa3d", "lamina", "dividida", "comparador", "terminal", "contador", "progreso", "tabla-barras", "tira-film", "tarjeta-codigo", "ventana-app", "paisaje", "historia", "antes-despues", "grafico-barras", "grafico-linea", "carrera-barras", "bento", "captura", "imagen-fondo", "avatar", "clip"];
export const FORMATOS_TEXTO = ["titular", "bloque", "gancho", "lista", "cta", "subtitulo", "carrusel", "oferta", "testimonio", "lanzamiento", "ficha-producto", "dato"];
/** Formatos que dibujan su propio fondo (no dependen del fondo de la dirección). */
export const FORMATOS_FONDO_PROPIO = ["simulacion", "capa3d", "imagen-fondo", "historia", "lamina", "dividida", "paisaje", "comparador", "ventana-app", "tira-film", "captura", "clip"];
/** Formatos que ya se mueven solos con una cámara o un recorrido propios. */
export const FORMATOS_CAMARA_PROPIA = ["campo-puntos", "simulacion", "capa3d", "lamina", "historia", "tira-film", "comparador", "paisaje", "ventana-app", "captura", "terminal", "tarjeta-codigo", "contador", "progreso", "tabla-barras"];

export interface GolpeMedido { escena: number; formato: string; dur: number; galeria: boolean }
/** Los golpes de un video compilado: cada cambio de idea (zona de la lámina, cuadro de la tira, acción de una historia, golpe declarado, o la escena entera). */
/**
 * Cortes de plano MEDIDOS dentro de una escena animada por código (`datos.medida`, fuente «caja»: la caja dibujó ese mismo código, función pura de t,
 * y midió cada salto de encuadre). Solo los que caen a más de 0,3 s de los bordes de la escena. 2026-11-22: la cámara del animador corta dentro de su
 * código, así que esos cortes son los golpes de la escena (no se le exigen sub-planos del montaje). Una escena sin medida no gana golpes.
 */
export function cortesMedidos(datos: unknown, dur: number): number[] {
  const m = (datos as { medida?: { fuente?: unknown; cortes?: unknown } } | undefined)?.medida;
  if (!m || m.fuente !== "caja" || !Array.isArray(m.cortes)) return [];
  return [...new Set(m.cortes.map(Number).filter(t => Number.isFinite(t) && t > 0.3 && t < dur - 0.3))].sort((a, b) => a - b);
}
export function golpesDe(c: Compilado): GolpeMedido[] {
  const out: GolpeMedido[] = [];
  c.escenas.forEach((e, i) => {
    const n = i + 1;
    if (e.golpes?.length) { for (const g of e.golpes) out.push({ escena: n, formato: e.formato, dur: g.dur, galeria: g.dur <= GOLPE_RAPIDO_MAX + 0.2 }); return; }
    if (e.formato === "campo-puntos") {
      const estados = Array.isArray(e.datos.estados) ? e.datos.estados.length : 1;
      for (let j = 0; j < estados; j++) out.push({ escena: n, formato: e.formato, dur: e.dur / estados, galeria: false });
      return;
    }
    if (e.formato === "tira-film") { const k = ((e.datos.cuadros as unknown[]) ?? []).length || 1, cada = Number(e.datos.cada) || 1.4; for (let j = 0; j < k; j++) out.push({ escena: n, formato: e.formato, dur: cada, galeria: true }); return; }
    if (e.formato === "lamina") { const k = ((e.datos.zonas as unknown[]) ?? []).length || 1, z = Math.max(0.5, (e.dur - 1.4) / k); for (let j = 0; j < k; j++) out.push({ escena: n, formato: e.formato, dur: Math.round(z * 100) / 100, galeria: false }); return; }
    if (e.formato === "simulacion") { const cs = cortesMedidos(e.datos, e.dur); if (cs.length) { let a = 0; for (const x of [...cs, e.dur]) { out.push({ escena: n, formato: e.formato, dur: Math.round((x - a) * 100) / 100, galeria: false }); a = x; } return; } }
    if (e.formato === "historia" && e.h) { for (const cam of e.h.cam) { const d = cam.t1 - cam.t0; if (d > 0.4) out.push({ escena: n, formato: e.formato, dur: Math.round(d * 100) / 100, galeria: false }); } return; }
    out.push({ escena: n, formato: e.formato, dur: e.dur, galeria: false });
  });
  return out;
}

export interface Evaluacion {
  /** Lo que incumple (el motivo va tal cual a la IA para que corrija). */
  errores: string[];
  datos: { formatos: string[]; distintos: number; golpes: { n: number; min: number; max: number; media: number; fuera: number }; texto: number; visuales: number; conFondo: number; total: number };
}
export const lisoDe = (g: Guion, cat: Catalogo): boolean => {
  const f = g.direccion?.fondo?.tipo ?? (cat.estilos[g.estilo]?.fondo as { tipo?: string } | undefined)?.tipo ?? "liso";
  return f === "liso";
};
/**
 * Evalúa un guion contra las reglas de dirección. `imagenesDisponibles`: hay generación local de imágenes configurada; `imagenes`: cuántas pidió el plan.
 * Las reglas se comprueban sobre lo que el motor va a dibujar (formatos, duraciones compiladas, dirección), no sobre lo que la IA dice que hizo.
 */
export function evaluarGuion(g: Guion, o: { cat?: Catalogo; imagenesDisponibles?: boolean; imagenes?: number } = {}): Evaluacion {
  const cat = o.cat ?? catalogo(), er: string[] = [], comp = compilarGuion(g, { cat }), fm = g.escenas.map(e => e.formato), n = fm.length, dir = g.direccion;
  const golpes = golpesDe(comp), rapido = dir?.ritmo === "rapido";
  // 1) gancho de contraste en los primeros 2 s
  if (!FORMATOS_GANCHO.includes(fm[0])) er.push(`La escena 1 es «${fm[0]}»: un título o texto quieto no engancha. Abre con un gancho de CONTRASTE en los primeros 2 s: «gancho» con una frase fuerte, «comparador» o «antes-despues», «dividida», «terminal» que se teclea, «contador», «lamina», una imagen con cámara o un personaje.`);
  // 2) golpes de 2 a 3,5 s (1,2 a 1,6 en galería rápida)
  const fuera = golpes.filter(x => (x.galeria ? x.dur < GOLPE_RAPIDO_MIN - 0.25 || x.dur > GOLPE_MAX + 0.7 : x.dur < (rapido ? GOLPE_RAPIDO_MIN : GOLPE_MIN) - 0.3 || x.dur > GOLPE_MAX + 0.7));
  if (fuera.length > Math.max(0, Math.floor(golpes.length * 0.25)) || golpes.some(x => x.dur > 6.5)) {
    er.push(`Los golpes (cambios visuales dentro de una idea) deben durar de ${GOLPE_MIN} a ${GOLPE_MAX} s (${GOLPE_RAPIDO_MIN} a ${GOLPE_RAPIDO_MAX} s en una galería rápida). Se pasan: ${fuera.slice(0, 5).map(x => `escena ${x.escena} «${x.formato}» ${Math.round(x.dur * 10) / 10} s`).join(", ")}. Declara «golpes» para revelar detalles durante la frase o divide en escenas por ideas completas; nunca cortes la narración a mitad de frase.`);
  }
  // 3) variedad de formatos y repeticiones
  const distintos = new Set(fm).size;
  if (n >= 3 && distintos < 3) er.push(`Solo usas ${distintos} formato(s) distinto(s) (${[...new Set(fm)].join(", ")}): usa al menos 3 formatos distintos.`);
  for (let i = 2; i < n; i++) if (fm[i] === fm[i - 1] && fm[i] === fm[i - 2]) { er.push(`El formato «${fm[i]}» se repite tres veces seguidas (escenas ${i - 1} a ${i + 1}): ningún formato va tres veces seguidas.`); break; }
  // 4) fondo no liso en la mayoría de las escenas
  const liso = lisoDe(g, cat), conFondo = fm.filter(f => FORMATOS_FONDO_PROPIO.includes(f) || !liso).length;
  if (n >= 3 && conFondo < Math.ceil(n * 0.5)) er.push(`El fondo es liso en la mayoría de las escenas (${n - conFondo} de ${n}): pon direccion.fondo {tipo: malla | degradado | patron} o usa formatos con imagen, lámina, dividida o personajes.`);
  // 5) al menos un movimiento de cámara por escena de más de 3 s
  const sinCam = comp.escenas.map((e, i) => ({ e, i })).filter(({ e }) => e.dur > 3 && !e.camara && !FORMATOS_CAMARA_PROPIA.includes(e.formato)).map(({ i }) => i + 1);
  if (sinCam.length) er.push(`Las escenas ${sinCam.join(", ")} duran más de 3 s sin ningún movimiento de cámara: pon «camara» (acercar, alejar, izquierda, derecha, arriba, abajo, orbita) o usa un formato que se mueva solo (lámina, comparador, tira-film…).`);
  // 6) cierre con llamado en caja grande
  if (fm[n - 1] !== "cta") er.push(`La última escena es «${fm[n - 1]}»: cierra con un llamado a la acción en caja grande (formato «cta»).`);
  // 7) paleta: fondo + neutro + 1 o 2 acentos
  const pal = dir?.paleta;
  if (!pal || !pal.fondo || !pal.texto || !pal.acento) er.push("Falta direccion.paleta: un color de fondo, un neutro (texto) y 1 o 2 acentos (acento y acento2), elegidos por el ánimo del tema.");
  // 8) imágenes si hay generación local; si no, piezas de prueba por código
  const texto = fm.filter(f => FORMATOS_TEXTO.includes(f)).length, visuales = fm.filter(f => FORMATOS_VISUALES.includes(f)).length;
  if (o.imagenesDisponibles === true) {
    if (!(o.imagenes && o.imagenes >= 1)) er.push("Hay generación local de imágenes: PIDE de 1 a 3 imágenes («imagenes»: [{escena, prompt}]) con descripción cinematográfica en inglés (encuadre, lente, dirección y dureza de la luz, hora, paleta coherente con la del video, textura; sin texto, logos, marcas ni personas reales) y úsalas en escenas «imagen-fondo» con luz, velo y cámara.");
  } else if (n >= 3 && !(o.imagenes && o.imagenes > 0)) {
    if (visuales < 1 && !(g.atmosfera ?? dir?.atmosfera)) er.push("No hay imágenes locales: compensa con piezas hechas por código. Usa al menos 1 escena visual (lamina, dividida, comparador, terminal, contador, tabla-barras, tira-film, tarjeta-codigo, historia, paisaje) o una atmósfera.");
    if (texto > Math.ceil(n * 0.6)) er.push(`${texto} de ${n} escenas son texto sobre fondo: nunca armes el video con puras escenas de texto. Cambia algunas por lámina, dividida, comparador, terminal, contador o tabla-barras.`);
  }
  // 9) con imágenes: luz, velo y cámara
  if ((o.imagenes ?? 0) > 0) {
    const luz = dir?.luz;
    if (!luz || !((luz.velo && luz.velo !== "ninguno") || (luz.vineta ?? 0) > 0 || luz.tinte)) er.push("Las imágenes necesitan luz: pon direccion.luz con velo (abajo, completo o lateral), viñeta o tinte para que el texto se lea y la imagen tenga atmósfera.");
    const sinCamImg = g.escenas.filter(e => typeof e.datos.imagen === "string" && !e.camara).length;
    if (sinCamImg) er.push("Las escenas con imagen deben llevar «camara» (acercar, alejar, orbita…): una imagen quieta se ve muerta.");
  }
  return { errores: er, datos: { formatos: fm, distintos, golpes: { n: golpes.length, min: golpes.length ? Math.min(...golpes.map(x => x.dur)) : 0, max: golpes.length ? Math.max(...golpes.map(x => x.dur)) : 0, media: golpes.length ? Math.round(golpes.reduce((a, x) => a + x.dur, 0) / golpes.length * 100) / 100 : 0, fuera: fuera.length }, texto, visuales, conFondo, total: comp.total } };
}

/** Descripciones cinematográficas: cuántos de los seis grupos (encuadre, lente, luz, hora, paleta, textura) nombra un prompt de imagen. */
const GRUPOS_FOTO: Array<[string, RegExp]> = [
  ["encuadre", /\b(close[- ]?up|wide|medium shot|macro|overhead|aerial|low[- ]angle|high[- ]angle|over-the-shoulder|establishing|framing|centered|rule of thirds|shot)\b/i],
  ["lente", /\b(\d{2,3} ?mm|lens|bokeh|depth of field|shallow focus|telephoto|wide[- ]angle lens|fisheye|anamorphic)\b/i],
  ["luz", /\b(light|lighting|backlit|rim light|key light|softbox|hard light|soft light|diffused|harsh|neon|glow|shadows?)\b/i],
  ["hora", /\b(dawn|sunrise|sunset|dusk|noon|midday|night|morning|golden hour|blue hour|twilight|overcast|afternoon)\b/i],
  ["paleta", /\b(palette|teal|orange|cyan|magenta|crimson|amber|monochrome|muted|pastel|colors?|tones?|hues?|#[0-9a-f]{6})\b/i],
  ["textura", /\b(grain|texture|textured|matte|glossy|film|dust|rough|brushed|weathered|concrete|paper|velvet|metal|wood|fabric|noise)\b/i],
];
export function gruposFoto(prompt: string): string[] { return GRUPOS_FOTO.filter(([, re]) => re.test(prompt)).map(([k]) => k); }

/**
 * POLÍTICA DEL DIRECTOR: rechazar y reintentar SOLO lo que exige criterio de la IA; corregir por código todo lo mecánico (cada llamada a la IA son ~1 minuto).
 *
 *  | Regla / validación                                           | Qué pasa                                   | Dónde |
 *  |--------------------------------------------------------------|--------------------------------------------|-------|
 *  | prompt de imagen demasiado largo (> 1200 caracteres)         | SE CORRIGE: recorta en la última frase o coma | director.ts (ajustarPrompt) |
 *  | prompt de imagen demasiado corto (< 20) o sin 4 de 6 elementos | SE RECHAZA (pide criterio fotográfico)    | director.ts (validarPlan) |
 *  | número fuera de rango (palabrasPorGrupo, tamaños, opacidades, duraciones de transición, pesos, ángulos, etc.) | SE CORRIGE: se acota al rango válido | acotarCrudo + guion.ts (AJUSTE.acotar) |
 *  | enum con mayúsculas/acentos distintos («Lista», «FADE»)       | SE CORRIGE: se lee como el valor válido    | guion.ts (checkCampo «opciones») |
 *  | campo desconocido inofensivo                                  | SE CORRIGE: se ignora con aviso            | guion.ts (checkCampos) |
 *  | escena > 3 s sin cámara                                       | SE CORRIGE: cámara variada y determinista por semilla | corregirMecanico |
 *  | fondo liso en la mayoría de las escenas                       | SE CORRIGE: patrón/malla/degradado por semilla | corregirMecanico |
 *  | falta cierre con «cta»                                        | SE CORRIGE: se agrega un cta con el último texto | corregirMecanico |
 *  | mismo formato de texto 3 veces seguidas                       | SE CORRIGE si es bloque/gancho/titular (conversión segura de datos); si no, SE RECHAZA | corregirMecanico |
 *  | imágenes sin luz/velo o sin cámara                            | SE CORRIGE: velo + viñeta y cámara por defecto | corregirMecanico |
 *  | texto en pantalla que repite la voz                           | SE CORRIGE: no se dibuja el subtítulo de esa escena | guion.ts (textoRepiteVoz) |
 *  | gancho: primera escena es un título/texto quieto              | SE RECHAZA (hay que elegir otro formato)   | evaluarGuion |
 *  | golpes fuera de 2–3,5 s                                       | SE RECHAZA (hay que acortar voz / partir)  | evaluarGuion |
 *  | menos de 3 formatos distintos                                 | SE RECHAZA                                 | evaluarGuion |
 *  | sin paleta propia (fondo + neutro + acentos)                  | SE RECHAZA (depende del tema)              | evaluarGuion |
 *  | con Imagen local: no pidió imágenes                           | SE RECHAZA (hay que describirlas)          | evaluarGuion |
 *  | sin imágenes: demasiado texto / ninguna pieza visual          | SE RECHAZA (hay que cambiar de formato)    | evaluarGuion |
 *  | formato / estilo / campo requerido inexistente o faltante     | SE RECHAZA (no se puede inventar contenido) | guion.ts |
 */
const lim = (o: Record<string, unknown> | undefined, k: string, a: number, b: number, ruta: string, av: string[]): void => {
  if (!o || o[k] === undefined || o[k] === null || o[k] === "") return;
  const n = Number(o[k]); if (!Number.isFinite(n) || (n >= a && n <= b)) return;
  o[k] = Math.min(b, Math.max(a, n)); av.push(`${ruta}: «${k}» era ${n}; se acotó a ${o[k]}.`);
};
const ob = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : undefined);
/** Acota por código los números fuera de rango del guion CRUDO que entregó la IA (dirección, transiciones, subtítulos, atmósfera). Devuelve los avisos. */
export function acotarCrudo(g: Record<string, unknown>): string[] {
  const av: string[] = [], d = ob(g.direccion), luz = ob(d?.luz), fondo = ob(d?.fondo), tip = ob(d?.tipografia), sub = ob(g.subtitulos);
  lim(luz, "vineta", 0, 1, "direccion.luz", av); lim(luz, "viñeta", 0, 1, "direccion.luz", av); lim(luz, "grano", 0, 1, "direccion.luz", av); lim(luz, "desenfoqueFondo", 0, 40, "direccion.luz", av); lim(ob(luz?.tinte), "intensidad", 0, 1, "direccion.luz.tinte", av);
  lim(fondo, "angulo", 0, 360, "direccion.fondo", av); lim(fondo, "escala", 0.4, 3, "direccion.fondo", av);
  lim(tip, "pesoTitular", 100, 900, "direccion.tipografia", av); lim(tip, "pesoCuerpo", 100, 900, "direccion.tipografia", av);
  lim(ob(d?.atmosfera), "intensidad", 0, 1, "direccion.atmosfera", av); lim(ob(g.atmosfera), "intensidad", 0, 1, "atmosfera", av);
  lim(sub, "palabras", 2, 4, "subtitulos", av); if (sub && Number(sub.adelanto) > 0.5 && Number(sub.adelanto) < 10) lim(sub, "adelanto", 0, 0.5, "subtitulos", av);
  lim(g, "fps", 24, 60, "guion", av);
  const nz = (s: unknown) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (typeof d?.ritmo === "string") d.ritmo = nz(d.ritmo);
  (Array.isArray(g.escenas) ? g.escenas : []).forEach(e => { const o = ob(e); if (!o) return; if (typeof o.formato === "string") o.formato = nz(o.formato); if (typeof o.camara === "string") o.camara = nz(o.camara); const tr = ob(o.transicion); if (tr && typeof tr.tipo === "string") tr.tipo = nz(tr.tipo); });
  (Array.isArray(g.escenas) ? g.escenas : []).forEach((e, i) => { const t = ob(ob(e)?.transicion); lim(t, "dur", 0.1, 1, `Escena ${i + 1}.transicion`, av); });
  return av;
}

/** Cámara por defecto según el formato: alterna de forma determinista (semilla + posición). */
export function camaraPorDefecto(formato: string, i: number, sem: number): string {
  const lista = formato === "imagen-fondo" ? ["acercar", "alejar", "paralaje", "foco"] : ["acercar", "derecha", "alejar", "izquierda", "paralaje", "paneo-inercia"];
  return lista[(sem + i) % lista.length];
}
const TEXTO_BASE = ["bloque", "gancho", "titular"];
const textoDe = (d: Record<string, unknown>): string => String(d.texto ?? d.frase ?? d.titular ?? d.titulo ?? "").replace(/\*/g, "");
/**
 * Correcciones MECÁNICAS de un guion ya validado (ver la tabla de arriba): cámara en escenas de más de 3 s, fondo no liso, cierre con cta, tres formatos de texto
 * iguales seguidos y luz para las imágenes. Muta el guion y devuelve los avisos (qué se corrigió).
 */
export function corregirMecanico(g: Guion, cat: Catalogo, sem: number): string[] {
  const av: string[] = [];
  if (!g.escenas.length) return av;
  const dir = (g.direccion = g.direccion ?? ({} as never)) as NonNullable<Guion["direccion"]>;
  for (let i = 2; i < g.escenas.length; i++) {
    const [a, b, c] = [g.escenas[i - 2], g.escenas[i - 1], g.escenas[i]];
    if (a.formato === b.formato && b.formato === c.formato && TEXTO_BASE.includes(b.formato)) {
      const t = textoDe(b.datos), clave = (f: string) => f === "bloque" ? "texto" : f === "gancho" ? "frase" : "titular";
      const alt = TEXTO_BASE.find(f => f !== b.formato && t.length <= (cat.formatos[f].campos.find(x => x.clave === clave(f))?.maxCaracteres ?? 80));
      if (alt && t) { b.datos = { [clave(alt)]: t }; av.push(`Escena ${i}: «${b.formato}» tres veces seguidas; la del medio pasó a «${alt}».`); b.formato = alt; }
    }
  }
  const comp = compilarGuion(g, { cat });
  let nCam = 0;
  g.escenas.forEach((e, i) => { if (!e.camara && ((comp.escenas[i].dur > 3 && !FORMATOS_CAMARA_PROPIA.includes(e.formato)) || typeof e.datos.imagen === "string")) { e.camara = camaraPorDefecto(e.formato, nCam, sem) as never; nCam++; } });       // el contador (no la posición) alterna: dos escenas con imagen nunca repiten cámara
  if (nCam) av.push(`Cámara asignada por código a ${nCam} escena(s) que duraban más de 3 s (o llevaban imagen) sin movimiento.`);
  if (g.escenas.length >= 3 && lisoDe(g, cat) && g.escenas.filter(e => FORMATOS_FONDO_PROPIO.includes(e.formato)).length < Math.ceil(g.escenas.length * 0.5)) {
    dir.fondo = ([{ tipo: "malla" }, { tipo: "patron", patron: "puntos", escala: 1 }, { tipo: "degradado", angulo: sem % 360 }] as never[])[sem % 3]; av.push("Fondo liso: se aplicó un fondo con vida (resplandor y patrón) a la dirección.");
  }
  if (g.escenas.some(e => typeof e.datos.imagen === "string") && !(dir.luz && ((dir.luz.velo && dir.luz.velo !== "ninguno") || (dir.luz.vineta ?? 0) > 0 || dir.luz.tinte))) { dir.luz = { ...(dir.luz ?? {}), velo: "abajo", vineta: 0.3 }; av.push("Las imágenes no tenían luz: se agregó velo y viñeta."); }
  const ult = g.escenas[g.escenas.length - 1];
  if (g.escenas.length >= 2 && ult.formato !== "cta" && !g.historia) {
    const t = textoDe(ult.datos) || String(g.titulo ?? "Sigue leyendo");
    g.escenas.push({ formato: "cta", datos: { texto: rotuloEntero(t, 58, "Conoce los detalles"), accion: "Descúbrelo" }, dur: "auto", camara: camaraPorDefecto("cta", g.escenas.length, sem) } as never); av.push("Faltaba el cierre en caja: se agregó un «cta».");
  }
  return av;
}
