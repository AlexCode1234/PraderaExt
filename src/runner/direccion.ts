/**
 * DIRECCIÓN DE VIDEO (guion.direccion): paleta, tipografía, ritmo, luz, fondo y semilla. Todo opcional.
 * Aquí se valida y sanea con mensajes en español; el color y el contraste los calcula media/video/pradera-direccion.js, el MISMO archivo
 * que usa la página del video, así lo que se valida es lo que se dibuja. Sin red.
 */
export interface CapaCamara { z: number; x: number; y: number; rot: number }
export interface CajaTexto { x0: number; y0: number; x1: number; y1: number }
export interface CtxCamara { zoomSeguro?: number; W?: number; H?: number; foco?: { x: number; y: number; w: number; h: number } | null; ruta?: Array<{ u: number; x: number; y: number }> | null; caja?: CajaTexto | null; seguro?: { x: number; y: number; w: number; h: number } | null }
/** Cámara con capas: fondo del estilo, contenido de la escena y atmósfera; `blur` = desenfoque en px del video de 1080 (foco). */
export interface CamaraCapas { fondo: CapaCamara; medio: CapaCamara; frente: CapaCamara; blur: { fondo: number; medio: number } }
// eslint-disable-next-line @typescript-eslint/no-var-requires
export const PD = require("../../media/video/pradera-direccion.js") as {
  RITMOS: Record<string, { durK: number; stagger: number | null; transK: number; energia: string | null }>; PATRONES: string[]; FONDOS: string[]; VELOS: string[]; CAMARAS: string[];
  hex(s: unknown): number[] | null; contraste(a: string, b: string): number; garantizarPaleta(p: Record<string, string>): { paleta: Record<string, string>; ajustes: string[] };
  paletaDePixeles(d: ArrayLike<number>, w: number, h: number): Record<string, string>; coloresDominantes(d: ArrayLike<number>, w: number, h: number, n?: number): Array<{ c: number[]; n: number }>;
  estiloConDireccion(def: unknown, dir: unknown, paletaImg?: unknown): { def: Record<string, unknown>; ajustes: string[] };
  camara(t: string, u: number, tl: number, s: unknown): { z: number; x: number; y: number; rot: number };
  CAMARAS_NUEVAS: string[]; ENCUADRES: string[]; ZOOM_SEGURO: number;
  camaraEscena(esc: { camara?: string; encuadre?: string }, u: number, tl: number, semilla: unknown, ctx?: CtxCamara): CamaraCapas;
  limitarATexto(c: CapaCamara, caja: CajaTexto | null | undefined, seguro: { x: number; y: number; w: number; h: number } | null | undefined, W: number, H: number, kz?: number): CapaCamara;
  inerciaCurva(u: number): number;
  TOMA_MAX: number; CON_CAMARA_MAX: number; PLANO_SEG: Record<string, number>; CLASICAS: string[];
  subPlanos(dur: number, o?: { ritmo?: string; encuadre?: string; camara?: string; semilla?: number }): PlanoEscena[] | null;
  planoEn(planos: PlanoEscena[], t: number): number;
  camaraPlano(planos: PlanoEscena[], t: number, tl: number, semilla: unknown, ctx?: CtxCamara): CamaraCapas & { plano: number };
  envolvente(c: ArrayLike<number>[], rate: number, paso?: number): { paso: number; v: number[] }; ampEn(e: unknown, t: number): number;
};

/** Un sub-plano de una escena (corte de plano DENTRO de la escena): segundos desde su inicio, encuadre, movimiento y giro (-1, 0, 1). */
export interface PlanoEscena { de: number; a: number; encuadre: string; camara: string | null; angulo: number }
/** Ninguna toma quieta más de esto (segundos): lo mide la hoja de contacto («toma-sostenida») y lo cumplen los sub-planos automáticos. */
export const TOMA_MAX_SEG = 3;
/** Formatos que NO se parten en sub-planos: tienen su propia cámara o su propio dibujo de cuadro completo (3D, simulación, historia) o un recorrido interno (lámina, comparador). */
export const PLANOS_SIN = ["capa3d", "simulacion", "historia", "lamina", "comparador"] as const;
export const RITMOS = ["calmo", "medio", "rapido"] as const;
export const VELOS = ["ninguno", "abajo", "completo", "lateral"] as const;
export const FONDOS_DIR = ["liso", "degradado", "malla", "patron", "imagen"] as const;
export const PATRONES = ["puntos", "rejilla", "franjas", "columnas"] as const;
export const CAMARAS = ["ninguna", "acercar", "alejar", "izquierda", "derecha", "arriba", "abajo", "orbita", "sacudida", "revelado-lateral", "giro-cenital", "paralaje", "foco", "empuje-dato", "dolly-zoom", "paneo-inercia", "seguimiento", "temblor-mano"] as const;
/** Movimientos con capas (fondo, contenido, atmósfera), desenfoque y limitación a la zona segura: viven en media/video/pradera-direccion.js → PD.camaraEscena. */
export const CAMARAS_NUEVAS = ["revelado-lateral", "giro-cenital", "paralaje", "foco", "empuje-dato", "dolly-zoom", "paneo-inercia", "seguimiento", "temblor-mano"] as const;
/** Encuadre inicial de la escena: general (sin recorte), medio (acerca un 7 %) o detalle (un 15 %), hacia el elemento destacado. */
export const ENCUADRES = ["general", "medio", "detalle"] as const;
/** Cuándo usar cada movimiento nuevo (una línea por movimiento, con su intención narrativa): sale tal cual en el prompt del Director. */
export const DOC_CAMARAS: Record<(typeof CAMARAS_NUEVAS)[number], string> = {
  "revelado-lateral": "desplazamiento lateral desde detrás de un elemento cercano para descubrir al sujeto; en 2D, deslizamiento a la derecha",
  "giro-cenital": "ángulo casi vertical y rotación óptica sobre el centro; solo en capa3d con objeto volumétrico",
  paralaje: "fondo, contenido y clima se desplazan a distinta velocidad: profundidad y lugar; para abrir una escena o situar al espectador",
  foco: "el desenfoque pasa del contenido al fondo: «mira esto, no lo de atrás»; para pasar de la idea al dato o de contexto a protagonista",
  "empuje-dato": "acercamiento que se acelera hacia la cifra, la palabra clave o la imagen destacada: el remate de una escena con un dato fuerte",
  "dolly-zoom": "vértigo: el fondo crece mientras el contenido se aleja; solo para una revelación o un giro (una vez por video)",
  "paneo-inercia": "paneo lateral que arranca y frena suave con un leve rebote: para enumerar, pasar de un punto a otro o acompañar una lista",
  seguimiento: "la cámara acompaña al elemento que se desplaza (barra, cifra, ficha); sin elemento en movimiento hace un deslizamiento suave",
  "temblor-mano": "cámara en mano muy sutil: cercanía, testimonio, realismo o urgencia contenida; en escenas largas y calmas, nunca sobre texto denso",
};
export const DOC_ENCUADRES = "encuadre inicial: general = el cuadro entero (ubica), medio = un recorte suave (acción, explicación), detalle = recorte cerrado hacia el dato (remate, primer plano)";
/** Lo que el guion puede pedir como transición, con sus nombres de la dirección (barrido = cortina, empuje = deslizar). */
export const TRANSICION_ALIAS: Record<string, string> = { barrido: "cortina", empuje: "deslizar" };

export const CASAS = ["brutalista", "brillo", "collage", "vector"] as const;
export const HORAS_ATM = ["amanecer", "dia", "mediodia", "atardecer", "penumbra", "noche"] as const;
export const CLIMAS_ATM = ["ninguno", "lluvia", "niebla", "lluvia-niebla"] as const;
/** Atmósfera 2D: hora del día (tinte por multiplicador de color), clima, dirección de la luz, luna y bucle exacto. Los cambios hacen una transición de ~1 s. */
export interface Atmosfera {
  hora?: (typeof HORAS_ATM)[number]; clima?: (typeof CLIMAS_ATM)[number]; luz?: "izq" | "der"; luna?: boolean; bucle?: boolean; intensidad?: number;
  cambios?: Array<{ t: number; hora?: (typeof HORAS_ATM)[number]; clima?: (typeof CLIMAS_ATM)[number] }>;
}
export function validarAtmosfera(raw: unknown, ruta: string, er: string[]): Atmosfera | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) { er.push(`${ruta}: «atmosfera» debe ser un objeto {hora?, clima?, luz?, luna?, bucle?, cambios?}.`); return undefined; }
  const a: Atmosfera = {};
  if (raw.hora !== undefined) { if (!(HORAS_ATM as readonly string[]).includes(String(raw.hora))) er.push(`${ruta}: atmosfera.hora debe ser una de: ${HORAS_ATM.join(", ")}.`); else a.hora = raw.hora as "dia"; }
  if (raw.clima !== undefined) { if (!(CLIMAS_ATM as readonly string[]).includes(String(raw.clima))) er.push(`${ruta}: atmosfera.clima debe ser uno de: ${CLIMAS_ATM.join(", ")}.`); else a.clima = raw.clima as "lluvia"; }
  if (raw.luz !== undefined) { if (!["izq", "der"].includes(String(raw.luz))) er.push(`${ruta}: atmosfera.luz es de dónde viene la luz: izq o der.`); else a.luz = raw.luz as "izq"; }
  if (raw.luna !== undefined) a.luna = raw.luna === true || raw.luna === "true";
  if (raw.bucle !== undefined) a.bucle = raw.bucle === true || raw.bucle === "true";
  if (raw.intensidad !== undefined) { const n = nn(raw.intensidad); if (!(n >= 0 && n <= 1)) er.push(`${ruta}: atmosfera.intensidad debe estar entre 0 y 1.`); else a.intensidad = n; }
  if (raw.cambios !== undefined) {
    if (!Array.isArray(raw.cambios)) er.push(`${ruta}: atmosfera.cambios debe ser una lista [{t, hora?, clima?}].`);
    else {
      const lista: NonNullable<Atmosfera["cambios"]> = [];
      raw.cambios.slice(0, 12).forEach((c, i) => {
        if (!isObj(c) || !(nn(c.t) >= 0)) { er.push(`${ruta}: atmosfera.cambios[${i + 1}] necesita «t» (segundo del video) y hora o clima.`); return; }
        const o: NonNullable<Atmosfera["cambios"]>[number] = { t: nn(c.t) };
        if (c.hora !== undefined) { if (!(HORAS_ATM as readonly string[]).includes(String(c.hora))) { er.push(`${ruta}: atmosfera.cambios[${i + 1}].hora debe ser una de: ${HORAS_ATM.join(", ")}.`); return; } o.hora = c.hora as "dia"; }
        if (c.clima !== undefined) { if (!(CLIMAS_ATM as readonly string[]).includes(String(c.clima))) { er.push(`${ruta}: atmosfera.cambios[${i + 1}].clima debe ser uno de: ${CLIMAS_ATM.join(", ")}.`); return; } o.clima = c.clima as "lluvia"; }
        if (o.hora === undefined && o.clima === undefined) { er.push(`${ruta}: atmosfera.cambios[${i + 1}] debe cambiar la hora o el clima.`); return; }
        lista.push(o);
      });
      if (lista.length) a.cambios = lista;
    }
  }
  return a;
}

export interface Direccion {
  paleta?: { fondo: string; fondo2?: string; texto: string; acento: string; acento2?: string; tenue?: string };
  paletaDesde?: "imagen";
  tipografia?: { titular?: string; cuerpo?: string; pesoTitular?: number; pesoCuerpo?: number; mayusculas?: boolean };
  ritmo?: (typeof RITMOS)[number];
  transicion?: string;
  luz?: { velo?: (typeof VELOS)[number]; vineta?: number; grano?: number; tinte?: { color: string; intensidad: number }; desenfoqueFondo?: number };
  fondo?: { tipo: (typeof FONDOS_DIR)[number]; colores?: string[]; angulo?: number; patron?: (typeof PATRONES)[number]; escala?: number; imagen?: string };
  semilla?: number | string;
  /** Estilo de casa: sombra dura sin desenfoque (brutalista), brillo de acento, papel recortado (collage) o vector plano. */
  casa?: (typeof CASAS)[number];
  /** Atmósfera de todo el video (también se puede poner por escena). */
  atmosfera?: Atmosfera;
  /** Lo que el motor corrigió (por contraste, por ejemplo). Lo escribe el validador; lo que venga de fuera se ignora. */
  ajustes?: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nn = (v: unknown) => (typeof v === "number" ? v : Number(v));

/** Familias tipográficas que la extensión ya trae (las de `media/fonts/fuentes.json`). */
export function tipografiasDisponibles(fuentes: Record<string, unknown>): string[] { return Object.keys(fuentes); }

export function validarDireccion(raw: unknown, familias: string[], er: string[], av: string[], tieneImagen: boolean): Direccion | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) { er.push("«direccion» debe ser un objeto {paleta?, tipografia?, ritmo?, transicion?, luz?, fondo?, semilla?}."); return undefined; }
  const d: Direccion = {}, ajustes: string[] = [];
  const hexc = (v: unknown, ruta: string): string | undefined => { const h = PD.hex(v); if (!h) { er.push(`${ruta} debe ser un color hexadecimal como #1a2b3c (llegó ${JSON.stringify(v)}).`); return undefined; } return "#" + h.map(x => x.toString(16).padStart(2, "0")).join(""); };
  for (const k of Object.keys(raw)) if (!["paleta", "paletaDesde", "tipografia", "ritmo", "transicion", "luz", "fondo", "semilla", "ajustes", "casa", "atmosfera"].includes(k)) av.push(`direccion: el campo «${k}» no existe y se ignoró.`);
  if (raw.paleta !== undefined) {
    if (!isObj(raw.paleta)) er.push("«direccion.paleta» debe ser un objeto {fondo, texto, acento, fondo2?, acento2?, tenue?}.");
    else {
      const p: Record<string, string> = {}; let falta = false;
      for (const k of ["fondo", "texto", "acento"]) if (raw.paleta[k] === undefined) { er.push(`direccion.paleta: falta «${k}».`); falta = true; }
      for (const k of ["fondo", "fondo2", "texto", "acento", "acento2", "tenue"]) if (raw.paleta[k] !== undefined) { const c = hexc(raw.paleta[k], `direccion.paleta.${k}`); if (c) p[k] = c; else falta = true; }
      if (!falta) { const g = PD.garantizarPaleta(p); d.paleta = g.paleta as Direccion["paleta"]; ajustes.push(...g.ajustes); }
    }
  }
  if (raw.paletaDesde !== undefined) {
    if (raw.paletaDesde !== "imagen") er.push("«direccion.paletaDesde» solo puede ser \"imagen\" (la paleta sale de la imagen principal del guion).");
    else if (raw.paleta !== undefined) av.push("direccion: «paleta» manda sobre «paletaDesde»; se usó la paleta escrita.");
    else if (!tieneImagen) av.push("direccion.paletaDesde: el guion no tiene ninguna imagen; se ignoró y quedó la paleta del estilo.");
    else d.paletaDesde = "imagen";
  }
  if (raw.tipografia !== undefined) {
    if (!isObj(raw.tipografia)) er.push("«direccion.tipografia» debe ser un objeto {titular?, cuerpo?, pesoTitular?, pesoCuerpo?, mayusculas?}.");
    else {
      const t: NonNullable<Direccion["tipografia"]> = {};
      for (const k of ["titular", "cuerpo"] as const) if (raw.tipografia[k] !== undefined) {
        const f = String(raw.tipografia[k]), hit = familias.find(x => x.toLowerCase() === f.toLowerCase());
        if (!hit) er.push(`direccion.tipografia.${k}: «${f}» no viene con Pradera. Las que hay: ${familias.join(", ")}.`); else t[k] = hit;
      }
      for (const k of ["pesoTitular", "pesoCuerpo"] as const) if (raw.tipografia[k] !== undefined) { const n = nn(raw.tipografia[k]); if (!(n >= 100 && n <= 900)) er.push(`direccion.tipografia.${k} debe estar entre 100 y 900.`); else t[k] = Math.round(n / 100) * 100; }
      if (raw.tipografia.mayusculas !== undefined) t.mayusculas = raw.tipografia.mayusculas === true || raw.tipografia.mayusculas === "true";
      d.tipografia = t;
    }
  }
  if (raw.ritmo !== undefined) { if (!(RITMOS as readonly string[]).includes(String(raw.ritmo))) er.push(`direccion.ritmo debe ser uno de: ${RITMOS.join(", ")} (llegó «${String(raw.ritmo)}»).`); else d.ritmo = raw.ritmo as Direccion["ritmo"]; }
  if (raw.transicion !== undefined) { const t = tipoTransicion(raw.transicion); if (!t) er.push(`direccion.transicion debe ser una de: ${TRANSICIONES_DIRECCION.join(", ")} (llegó «${String(raw.transicion)}»).`); else d.transicion = t; }
  if (raw.luz !== undefined) {
    if (!isObj(raw.luz)) er.push("«direccion.luz» debe ser un objeto {velo?, vineta?, grano?, tinte?, desenfoqueFondo?}.");
    else {
      const L: NonNullable<Direccion["luz"]> = {}, l = raw.luz;
      if (l.velo !== undefined) { if (!(VELOS as readonly string[]).includes(String(l.velo))) er.push(`direccion.luz.velo debe ser uno de: ${VELOS.join(", ")}.`); else L.velo = l.velo as "abajo"; }
      const vin = l["viñeta"] ?? l.vineta;
      if (vin !== undefined) { const n = nn(vin); if (!(n >= 0 && n <= 1)) er.push("direccion.luz.viñeta debe estar entre 0 y 1."); else L.vineta = n; }
      if (l.grano !== undefined) { const n = nn(l.grano); if (!(n >= 0 && n <= 1)) er.push("direccion.luz.grano debe estar entre 0 y 1."); else L.grano = n; }
      if (l.desenfoqueFondo !== undefined) { const n = nn(l.desenfoqueFondo); if (!(n >= 0 && n <= 40)) er.push("direccion.luz.desenfoqueFondo debe estar entre 0 y 40 (píxeles del video de 1080)."); else L.desenfoqueFondo = n; }
      if (l.tinte !== undefined) {
        if (!isObj(l.tinte)) er.push("direccion.luz.tinte debe ser {color, intensidad}.");
        else { const c = hexc(l.tinte.color, "direccion.luz.tinte.color"), n = nn(l.tinte.intensidad ?? 0.3); if (!(n >= 0 && n <= 1)) er.push("direccion.luz.tinte.intensidad debe estar entre 0 y 1."); else if (c) L.tinte = { color: c, intensidad: n }; }
      }
      d.luz = L;
    }
  }
  if (raw.fondo !== undefined) {
    if (!isObj(raw.fondo) || !(FONDOS_DIR as readonly string[]).includes(String(raw.fondo.tipo))) er.push(`«direccion.fondo» debe ser {tipo} con tipo uno de: ${FONDOS_DIR.join(", ")}.`);
    else {
      const f = raw.fondo, o: NonNullable<Direccion["fondo"]> = { tipo: f.tipo as "liso" };
      if (f.colores !== undefined) { if (!Array.isArray(f.colores) || f.colores.length < 1 || f.colores.length > 4) er.push("direccion.fondo.colores debe ser una lista de 1 a 4 colores hexadecimales."); else { const cs = f.colores.map((c, i) => hexc(c, `direccion.fondo.colores[${i + 1}]`)).filter((c): c is string => !!c); if (cs.length === f.colores.length) o.colores = cs; } }
      if (f.angulo !== undefined) { const n = nn(f.angulo); if (!(n >= 0 && n <= 360)) er.push("direccion.fondo.angulo debe estar entre 0 y 360."); else o.angulo = n; }
      if (f.patron !== undefined) { if (!(PATRONES as readonly string[]).includes(String(f.patron))) er.push(`direccion.fondo.patron debe ser uno de: ${PATRONES.join(", ")}.`); else o.patron = f.patron as "puntos"; }
      if (f.escala !== undefined) { const n = nn(f.escala); if (!(n >= 0.4 && n <= 3)) er.push("direccion.fondo.escala debe estar entre 0,4 y 3."); else o.escala = n; }
      if (f.imagen !== undefined) o.imagen = String(f.imagen);
      if (o.tipo === "imagen" && !o.imagen) er.push("direccion.fondo de tipo imagen necesita «imagen» (la ruta de una imagen tuya).");
      d.fondo = o;
    }
  }
  if (raw.casa !== undefined) { if (!(CASAS as readonly string[]).includes(String(raw.casa))) er.push(`direccion.casa debe ser una de: ${CASAS.join(", ")} (estilos de casa).`); else d.casa = raw.casa as "brutalista"; }
  if (raw.atmosfera !== undefined) { const at = validarAtmosfera(raw.atmosfera, "direccion", er); if (at) d.atmosfera = at; }
  if (raw.semilla !== undefined) { if (typeof raw.semilla === "number" || typeof raw.semilla === "string") d.semilla = raw.semilla; else er.push("direccion.semilla debe ser un número o un texto."); }
  if (ajustes.length) { d.ajustes = ajustes; av.push(...ajustes.map(a => "direccion.paleta: " + a)); }
  return d;
}

/** Transiciones que dibuja la página (media/video/pradera-anim.js → A.TRANSICIONES): las clásicas y las MOTIVADAS (portal, barrido con desenfoque, glitch). */
export const TRANSICIONES_CANON = ["corte", "fundido", "deslizar", "cortina", "flash", "whip-pan", "zoom", "portal", "barrido-desenfoque", "glitch"] as const;
/** Las que cuentan algo (técnica de reel, 2026-11-21): el Director de cámara las elige por intención; ver DOC_TRANSICIONES. */
export const TRANSICIONES_MOTIVADAS = ["portal", "barrido-desenfoque", "glitch"] as const;
export const TRANSICIONES_DIRECCION = [...TRANSICIONES_CANON, "barrido", "empuje"] as const;
/** Cuándo usar cada transición (sale tal cual en el prompt del Director de cámara). */
export const DOC_TRANSICIONES: Record<(typeof TRANSICIONES_CANON)[number], string> = {
  corte: "corte seco: energía, ritmo, sobre el golpe",
  fundido: "pausa, paso del tiempo, cierre suave",
  deslizar: "lo siguiente empuja a lo anterior: lista, secuencia",
  cortina: "barrido limpio con una línea de acento: cambio de tema",
  flash: "golpe de luz: revelación o impacto",
  "whip-pan": "giro rápido de cámara: seguimos en el mismo lugar con energía",
  zoom: "entrar en el detalle de lo que se ve",
  portal: "espiral que se traga la escena y abre la siguiente por el centro: cambio de MUNDO o de escala, «entremos a ver cómo funciona por dentro» (a lo más una vez por video)",
  "barrido-desenfoque": "barrido con desenfoque de movimiento: la cámara gira con violencia hacia lo siguiente; causa → efecto, problema → solución",
  glitch: "cortes de señal con bandas desplazadas: error, render, código, algo que falla o se destapa (a lo más dos por video)",
};
/** Nombre canónico de una transición (acepta barrido y empuje) o null. */
export function tipoTransicion(v: unknown): string | null { const s = String(v ?? ""); const c = TRANSICION_ALIAS[s] ?? s; return (TRANSICIONES_CANON as readonly string[]).includes(c) ? c : null; }

// ---------------------------------------------------------------- mundos (metáfora visual por escena, media/video/pradera-mundos.js)
export const MUNDOS = ["hud-juego", "pelea", "noir", "wireframe", "ascii-glitch"] as const;
export type MundoTipo = (typeof MUNDOS)[number];
/** Un mundo cambia el GÉNERO visual de la escena (marco, HUD, color) sin cambiar su formato. Campos según el tipo; todos opcionales salvo `tipo`. */
export interface Mundo { tipo: MundoTipo; color?: string; puntaje?: number; desde?: number; nivel?: string; vidas?: number; a?: string; b?: string; remate?: string; colorRemate?: string; danoA?: number; golpes?: number[]; frame0?: number }
/** Metáfora de cada mundo (sale tal cual en el prompt del Director de arte). */
export const DOC_MUNDOS: Record<MundoTipo, string> = {
  "hud-juego": "videojuego con marcador (SCORE, NIVEL, vidas, +100 que suben): progreso, subir de nivel, sumar puntos, desbloquear; campos: puntaje (meta), nivel (rótulo corto), vidas 1-5",
  pelea: "juego de pelea con barras de vida A vs B y remate «DERROTADO»: vencer un problema, competencia, A contra B; campos: a, b (rótulos cortos, máx. 14 letras), remate",
  noir: "cine negro en blanco y negro con lluvia y UN solo color (el acento) que sobrevive: investigar, revisar, misterio, la pista clave; campos: color (el acento que queda)",
  wireframe: "rejilla de neón en perspectiva (plano de ingeniería): estructura, arquitectura, cómo está armado, tecnología; campos: color",
  "ascii-glitch": "render en caracteres con cortes de señal y «FRAME 0540»: render, error, depuración, código que se arma; campos: frame0",
};
export function validarMundo(raw: unknown, ruta: string, er: string[], av: string[]): Mundo | undefined {
  if (raw === undefined || raw === null || raw === "" || raw === "ninguno") return undefined;
  const m = typeof raw === "string" ? { tipo: raw } : raw;
  if (!isObj(m) || !(MUNDOS as readonly string[]).includes(String(m.tipo))) { er.push(`${ruta}: «mundo» debe ser {tipo} con tipo uno de: ${MUNDOS.join(", ")} (llegó ${JSON.stringify(isObj(m) ? m.tipo : raw)}).`); return undefined; }
  const o: Mundo = { tipo: m.tipo as MundoTipo };
  const corto = (k: "nivel" | "a" | "b" | "remate", max: number) => { if (m[k] === undefined) return; const t = String(m[k]).replace(/\s+/g, " ").trim(); if (!t) return; if (t.length > max) av.push(`${ruta}: mundo.${k} tenía más de ${max} caracteres y se recortó.`); o[k] = t.slice(0, max); };
  if (m.color !== undefined) { const h = PD.hex(m.color); if (!h) er.push(`${ruta}: mundo.color debe ser un color hexadecimal como #ffd400.`); else o.color = "#" + h.map(x => x.toString(16).padStart(2, "0")).join(""); }
  if (m.colorRemate !== undefined) { const h = PD.hex(m.colorRemate); if (!h) er.push(`${ruta}: mundo.colorRemate debe ser un color hexadecimal.`); else o.colorRemate = "#" + h.map(x => x.toString(16).padStart(2, "0")).join(""); }
  for (const k of ["puntaje", "desde"] as const) if (m[k] !== undefined) { const n = nn(m[k]); if (!(n >= 0 && n <= 999999)) er.push(`${ruta}: mundo.${k} debe ser un número de 0 a 999999.`); else o[k] = Math.round(n); }
  if (m.vidas !== undefined) { const n = nn(m.vidas); if (!(n >= 1 && n <= 5)) er.push(`${ruta}: mundo.vidas debe ser de 1 a 5.`); else o.vidas = Math.round(n); }
  if (m.danoA !== undefined) { const n = nn(m.danoA); if (!(n >= 0 && n <= 0.9)) er.push(`${ruta}: mundo.danoA (cuánta vida pierde A) va de 0 a 0,9.`); else o.danoA = n; }
  if (m.frame0 !== undefined) { const n = nn(m.frame0); if (!(n >= 0 && n <= 9999)) er.push(`${ruta}: mundo.frame0 va de 0 a 9999.`); else o.frame0 = Math.round(n); }
  if (m.golpes !== undefined) { if (!Array.isArray(m.golpes) || m.golpes.some(x => !(nn(x) >= 0))) er.push(`${ruta}: mundo.golpes es una lista de segundos desde el inicio de la escena.`); else o.golpes = m.golpes.map(nn).slice(0, 6); }
  corto("nivel", 14); corto("a", 14); corto("b", 14); corto("remate", 12);
  for (const k of Object.keys(m)) if (!["tipo", "color", "puntaje", "desde", "nivel", "vidas", "a", "b", "remate", "colorRemate", "danoA", "golpes", "frame0"].includes(k)) av.push(`${ruta}: mundo.${k} no existe y se ignoró.`);
  return o;
}

/** Semilla numérica estable de un texto o número (mismo valor, misma semilla). */
export function semillaNum(s: unknown): number {
  if (typeof s === "number" && Number.isFinite(s)) return Math.abs(Math.round(s)) >>> 0;
  let h = 0x811c9dc5; for (const ch of String(s ?? "")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193); } return h >>> 0;
}
