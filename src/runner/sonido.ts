/**
 * PLAN DE SONIDO DEL DIRECTOR (2026-11-20, fase 1). Módulo puro: sin VS Code ni disco.
 *
 * No es un formato paralelo: vive dentro del esquema que ya existe, `guion.audio`:
 *  · `audio.sonido`: efectos planificados por escena (gramática fuente + material + acción + espacio + distancia + intensidad, en inglés),
 *    con capa (AMB/FOL/SFX) y nivel en dB relativo a la voz. El motor aún no los renderiza solo: el plan se valida, se mide (regla `sfx-faltante`)
 *    y sirve para pedir cada efecto a ElevenLabs (`promptSfx` → `elevenSfx`).
 *  · `audio.musica.secciones`: bpm y energía por sección de la música.
 * Todo es OPCIONAL: un plan o un guion viejo sin estos campos sigue validando igual.
 */
export const CAPAS_SONIDO = ["AMB", "FOL", "SFX"] as const;
export const DISTANCIAS_SONIDO = ["close", "mid", "far"] as const;
export const INTENSIDADES_SONIDO = ["soft", "medium", "hard"] as const;
export const ENERGIAS_SECCION = ["baja", "media", "alta"] as const;
/** dB relativos a la voz: 0 = al nivel de la voz, negativo = por debajo. */
export const NIVEL_VOZ_DB: readonly [number, number] = [-36, 0];
export const SONIDO_MAX = 40, SECCIONES_MAX = 12, CAMPO_SONIDO_MAX = 60;
export const BPM_RANGO: readonly [number, number] = [50, 200];

export type CapaSonido = (typeof CAPAS_SONIDO)[number];
export interface EfectoPlan {
  escena: number; capa: CapaSonido; fuente: string; material: string; accion: string; espacio: string;
  distancia: (typeof DISTANCIAS_SONIDO)[number]; intensidad: (typeof INTENSIDADES_SONIDO)[number];
  nivel_voz_db: number; at?: number; loop?: boolean;
}
export interface SeccionMusica { de: number; a: number; energia: (typeof ENERGIAS_SECCION)[number]; bpm?: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const ESPANOL = /[áéíóúñ¿¡]|\b(el|la|los|las|un|una|de|del|al|y|en|con|sin|para|por|que)\b/i;
/** Sin nombres de artistas ni «al estilo de»: ni el motor de efectos ni el de música deben recibir referencias a obras o personas. */
const REFERENCIA_ARTISTA = [/\b(in the (style|manner) of|style of|sounds? like|inspired by|feat\.?)\b/i, /\bby [A-Z][a-z]+/];

function texto(v: unknown, ruta: string, campo: string, er: string[]): string | undefined {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (!s) { er.push(`${ruta}: «${campo}» es obligatorio (texto corto en inglés).`); return undefined; }
  if (s.length > CAMPO_SONIDO_MAX) { er.push(`${ruta}: «${campo}» pasa de ${CAMPO_SONIDO_MAX} caracteres: descríbelo en pocas palabras.`); return undefined; }
  if (ESPANOL.test(s)) { er.push(`${ruta}: «${campo}» debe estar en INGLÉS (tiene letras o palabras en español).`); return undefined; }
  if (REFERENCIA_ARTISTA.some(r => r.test(s))) { er.push(`${ruta}: «${campo}» no puede nombrar artistas ni pedir «al estilo de»: describe el sonido con fuente, material y acción.`); return undefined; }
  return s;
}

/** ¿El texto es inglés corto y sin referencias a artistas? (lo mismo que exige `validarSonido` a fuente, material, acción y espacio). */
export const esInglesSonido = (v: string): boolean => !!v.trim() && v.length <= CAMPO_SONIDO_MAX && !ESPANOL.test(v) && !REFERENCIA_ARTISTA.some(r => r.test(v));
/** Valida `audio.sonido`. `nEscenas` = escenas del guion (la escena del efecto debe existir). Los campos inválidos dan error (para reintentar), no se ignoran. */
export function validarSonido(raw: unknown, nEscenas: number): { lista: EfectoPlan[]; errores: string[] } {
  const er: string[] = [], lista: EfectoPlan[] = [];
  if (!Array.isArray(raw)) return { lista, errores: ["«audio.sonido» debe ser una lista de efectos {escena, capa, fuente, material, accion, espacio, distancia, intensidad, nivel_voz_db}."] };
  if (raw.length > SONIDO_MAX) er.push(`«audio.sonido» tiene ${raw.length} efectos y el máximo es ${SONIDO_MAX}.`);
  raw.slice(0, SONIDO_MAX).forEach((x, i) => {
    const r = `audio.sonido[${i + 1}]`, n0 = er.length;
    if (!isObj(x)) { er.push(`${r}: debe ser un objeto {escena, capa, fuente, material, accion, espacio, distancia, intensidad, nivel_voz_db}.`); return; }
    const escena = Number(x.escena);
    if (!Number.isInteger(escena) || escena < 1 || escena > nEscenas) er.push(`${r}: «escena» debe ser un número de escena que exista (1 a ${nEscenas}).`);
    if (!(CAPAS_SONIDO as readonly string[]).includes(String(x.capa))) er.push(`${r}: «capa» debe ser ${CAPAS_SONIDO.join(", ")} (AMB ambiente continuo · FOL pasos y roces · SFX golpes y puntuales).`);
    const fuente = texto(x.fuente, r, "fuente", er), material = texto(x.material, r, "material", er), accion = texto(x.accion, r, "accion", er), espacio = texto(x.espacio, r, "espacio", er);
    if (!(DISTANCIAS_SONIDO as readonly string[]).includes(String(x.distancia))) er.push(`${r}: «distancia» debe ser ${DISTANCIAS_SONIDO.join(", ")}.`);
    if (!(INTENSIDADES_SONIDO as readonly string[]).includes(String(x.intensidad))) er.push(`${r}: «intensidad» debe ser ${INTENSIDADES_SONIDO.join(", ")}.`);
    const nv = typeof x.nivel_voz_db === "number" ? x.nivel_voz_db : NaN;
    if (!(nv >= NIVEL_VOZ_DB[0] && nv <= NIVEL_VOZ_DB[1])) er.push(`${r}: «nivel_voz_db» es el nivel en dB relativo a la voz, entre ${NIVEL_VOZ_DB[0]} y ${NIVEL_VOZ_DB[1]} (llegó ${String(x.nivel_voz_db)}).`);
    if (x.at !== undefined && !(typeof x.at === "number" && x.at >= 0)) er.push(`${r}: «at» es el segundo del video en que suena (0 o más).`);
    if (x.loop !== undefined && typeof x.loop !== "boolean") er.push(`${r}: «loop» debe ser true o false.`);
    if (er.length === n0) lista.push({ escena, capa: x.capa as CapaSonido, fuente: fuente!, material: material!, accion: accion!, espacio: espacio!, distancia: x.distancia as "mid", intensidad: x.intensidad as "medium", nivel_voz_db: nv, ...(x.at !== undefined ? { at: x.at as number } : {}), ...(x.loop !== undefined ? { loop: x.loop as boolean } : {}) });
  });
  return { lista, errores: er };
}

/** Valida `audio.musica.secciones`: [{de, a, energia, bpm?}] en segundos, sin cruzarse. */
export function validarSecciones(raw: unknown): { lista: SeccionMusica[]; errores: string[] } {
  const er: string[] = [], lista: SeccionMusica[] = [];
  if (!Array.isArray(raw)) return { lista, errores: ["«audio.musica.secciones» debe ser una lista de {de, a, energia, bpm?}."] };
  if (raw.length > SECCIONES_MAX) er.push(`«audio.musica.secciones» tiene ${raw.length} y el máximo es ${SECCIONES_MAX}.`);
  let fin = 0;
  raw.slice(0, SECCIONES_MAX).forEach((x, i) => {
    const r = `audio.musica.secciones[${i + 1}]`, n0 = er.length;
    if (!isObj(x)) { er.push(`${r}: debe ser {de, a, energia, bpm?}.`); return; }
    const de = typeof x.de === "number" ? x.de : NaN, a = typeof x.a === "number" ? x.a : NaN;
    if (!(de >= 0 && a > de)) er.push(`${r}: «de» y «a» son segundos del video con 0 ≤ de < a.`);
    else if (de < fin) er.push(`${r}: la sección empieza (${de} s) antes de que termine la anterior (${fin} s).`);
    if (!(ENERGIAS_SECCION as readonly string[]).includes(String(x.energia))) er.push(`${r}: «energia» debe ser ${ENERGIAS_SECCION.join(", ")}.`);
    if (x.bpm !== undefined && !(typeof x.bpm === "number" && x.bpm >= BPM_RANGO[0] && x.bpm <= BPM_RANGO[1])) er.push(`${r}: «bpm» debe estar entre ${BPM_RANGO[0]} y ${BPM_RANGO[1]}.`);
    if (er.length === n0) { lista.push({ de, a, energia: x.energia as "media", ...(x.bpm !== undefined ? { bpm: x.bpm as number } : {}) }); fin = a; }
  });
  return { lista, errores: er };
}

/** Texto para ElevenLabs a partir del plan (≤450 caracteres, el tope de `elevenSfx`): fuente + acción sobre material, espacio, distancia, intensidad. */
export function promptSfx(e: EfectoPlan): string {
  return `${e.fuente} ${e.accion} on ${e.material}, in ${e.espacio}, ${e.distancia} distance, ${e.intensidad} intensity`.slice(0, 450);
}

/** Qué escenas tienen acción física (regla simple y documentada de `sfx-faltante`): su voz o el «que» de sus golpes nombran un impacto, un movimiento o una máquina. */
export const ACCION_FISICA = /\b(impacto|flash|pulso|golpe\w*|choc\w+|colisi\w*|ca[ei]\w*|ca[ií]d\w*|cay\w+|salt\w+|corr\w+|abre|abri\w+|cierra|cerr\w+|rompe|romp\w+|explot\w+|explosi\w*|patea|lanz\w+|arranc\w+|frena\w*|aceler\w+|dispar\w+|camin\w+|pisa\w*|derrap\w+|motor\w*|moto|espada\w*|puerta\w*|impact|crash|slam|punch|kick|skid)\b/i;
export function escenasConAccion(escenas: Array<{ voz?: unknown; golpes?: Array<{ que?: unknown }> }>): number[] {
  return escenas.flatMap((e, i) => ACCION_FISICA.test([typeof e.voz === "string" ? e.voz : "", ...(e.golpes ?? []).map(g => String(g.que ?? ""))].join(" ")) ? [i + 1] : []);
}

/** Sección del prompt del Director, generada de las constantes y validadores de arriba (nunca escrita a mano). */
export function docSonido(nEscenasEjemplo = 3): string {
  const ej: EfectoPlan[] = [
    { escena: 1, capa: "AMB", fuente: "city street at night", material: "wet asphalt", accion: "distant traffic hum", espacio: "open street", distancia: "far", intensidad: "soft", nivel_voz_db: -24, loop: true },
    { escena: Math.min(2, nEscenasEjemplo), capa: "SFX", fuente: "heavy metal door", material: "steel", accion: "slams shut", espacio: "concrete hallway", distancia: "close", intensidad: "hard", nivel_voz_db: -8 },
  ];
  return [
    "## PLAN DE SONIDO (guion.audio.sonido y guion.audio.musica.secciones; opcionales pero PÍDELOS: el control mide el audio del video final)",
    `audio.sonido = lista de efectos por escena: {escena (desde 1), capa: ${CAPAS_SONIDO.join("|")}, fuente, material, accion, espacio, distancia: ${DISTANCIAS_SONIDO.join("|")}, intensidad: ${INTENSIDADES_SONIDO.join("|")}, nivel_voz_db: ${NIVEL_VOZ_DB[0]} a ${NIVEL_VOZ_DB[1]} (dB relativo a la voz; 0 = igual que la voz), at? (segundo del video), loop? (true en ambientes)}.`,
    "Capas: AMB = ambiente continuo que no se corta con los cortes (nivel típico -24 a -18) · FOL = pasos y roces de cuerpos u objetos (-18 a -12) · SFX = golpes, impactos y motores puntuales (-12 a -6).",
    `Gramática de cada efecto: fuente + material + acción + espacio + distancia + intensidad. Todo en INGLÉS, hasta ${CAMPO_SONIDO_MAX} caracteres por campo, SIN nombres de artistas ni «in the style of».`,
    `Pon al menos un efecto (FOL o SFX) en cada escena con acción física (golpe, caída, choque, puerta, motor, paso): si no hay efecto planificado la hoja lo reporta como «sfx-faltante». Máximo ${SONIDO_MAX} efectos.`,
    `audio.musica.secciones = [{de, a, energia: ${ENERGIAS_SECCION.join("|")}, bpm? ${BPM_RANGO[0]} a ${BPM_RANGO[1]}}] en segundos, sin cruzarse (máximo ${SECCIONES_MAX}): sube la energía donde el montaje golpea y bájala bajo la voz.`,
    `EJEMPLO de audio.sonido (solo de forma): ${JSON.stringify(ej)}`,
  ].join("\n");
}

/**
 * Nivel de un conjunto de pistas (varias líneas de voz, o la música) para la regla `duck`: promedio de energía de sus LUFS ponderado por duración,
 * con la ganancia de cada una aplicada (20·log10 g). No incluye el ducking que aplica el mezclador: mide las pistas tal como entran.
 * `medir` lo entrega el motor (oido.medirAudio); una pista que no se puede medir se salta. undefined = ninguna se pudo medir.
 */
export async function nivelDePistas(pistas: Array<{ file: string; gain?: number }>, medir: (file: string) => Promise<{ duracion: number; volumen: { integrado: number | null } }>): Promise<{ volumen: { integrado: number } } | undefined> {
  let energia = 0, seg = 0;
  for (const p of pistas) {
    try {
      const m = await medir(p.file), l = m.volumen.integrado;
      if (l === null || !Number.isFinite(l) || !(m.duracion > 0)) continue;
      const g = p.gain !== undefined && p.gain > 0 ? 20 * Math.log10(p.gain) : 0;
      energia += m.duracion * 10 ** ((l + g) / 10); seg += m.duracion;
    } catch { /* una pista que no se mide no frena la hoja */ }
  }
  return seg > 0 ? { volumen: { integrado: Math.round(10 * Math.log10(energia / seg) * 10) / 10 } } : undefined;
}
