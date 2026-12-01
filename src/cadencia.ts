import { NOMBRES_REDES_VIDEO, modoPublicacion, type ModoPublicacion, type RedVideo } from "./publicaciones";

/**
 * CADENCIA POR BOT Y CANAL (2026-11-28, pedido del autor): «en LinkedIn dos veces al día, mañana y noche; en las demás varias veces al día con cada bot»
 * y «para LinkedIn prefiero aprobar yo: sale solo lo que apruebe». Módulo PURO (sin vscode ni disco): lo usan el motor (src/runner/cadencia.ts),
 * el panel (webview/cadencia.ts) y los unitarios.
 *
 *  - Un canal con cadencia tiene CUPOS diarios a horas locales de Chile (America/Santiago, con su cambio de hora). Cada cupo envía como máximo UNA pieza
 *    aprobada; sin pieza aprobada queda un HUECO registrado con su motivo (nunca se inventa ni se adelanta otra).
 *  - Modo por canal: LinkedIn por defecto en revisión humana aunque el bot publique por juez en otras redes; el resto hereda el modo del bot.
 *  - Enlace de destino medible (UTM) por bot: se agrega al texto solo donde el pie admite enlaces clicables.
 */
export const ZONA_CHILE = "America/Santiago";
export const TOLERANCIA_MIN = 90;
export const DIAS_EN_ESPERA = 2;
export const ANTICIPACION_MIN = 180;
export const MAX_CUPOS_CANAL = 12;
/** Instagram y TikTok no hacen clicable un enlace en el pie: ahí no se agrega el enlace de destino. */
export const REDES_SIN_ENLACE: readonly RedVideo[] = ["instagram", "tiktok"];

export interface CadenciaCanal {
  /** Horas locales «HH:MM» (America/Santiago), ordenadas y sin repetir. Vacío = el canal publica como siempre (sin cupos). */
  horas: string[];
  /** Modo de ESTE canal. Ausente = el por defecto (LinkedIn: revisión humana; el resto: el modo del bot). */
  modo?: ModoPublicacion;
  /**
   * Cuenta compartida (varios bots publican en la MISMA cuenta de este canal): los cupos son de la cuenta, no del bot. Estas horas son las que este bot
   * toma primero; si le falta pieza aprobada, otro bot de la cuenta puede usar el cupo (queda registrado). Ausente = turnos rotativos por día.
   */
  preferidas?: string[];
  /**
   * Nombre de la cuenta compartida: los bots con el MISMO nombre en este canal reparten sus cupos aunque Pradera vea cuentas distintas
   * (p. ej. lunita sin marca y Homura con marca, ambas sobre tu perfil personal de LinkedIn). Ausente = se agrupa por la cuenta real de destino.
   */
  compartida?: string;
}
export interface CadenciaBot {
  canales: Partial<Record<RedVideo, CadenciaCanal>>;
  /** Minutos después de la hora del cupo en que todavía se envía; pasado eso el cupo es hueco (nada de envíos tardíos de madrugada). */
  toleranciaMin?: number;
  /** Tope de piezas en espera = días × cupos diarios del canal con más cupos. */
  diasEnEspera?: number;
  /** Minutos antes de cada cupo en que el bot produce la pieza (solo si el bot no tiene horario propio). */
  anticipacionMin?: number;
  /** Enlace de destino medible: URL http(s) y campaña (por defecto el nombre del bot). */
  destino?: { url: string; campana?: string };
}

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const entero = (v: unknown, min: number, max: number, def: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== "" && v !== null && v !== undefined ? Math.min(max, Math.max(min, n)) : def; };
/** Normaliza lo que llega del panel o de un bot importado. Una cadencia vacía se conserva (`{canales:{}}`): dice «ya la configuré» y la migración no la pisa. */
export function cadenciaBot(v: unknown): CadenciaBot | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>, canales: CadenciaBot["canales"] = {};
  const cs = o.canales && typeof o.canales === "object" && !Array.isArray(o.canales) ? o.canales as Record<string, unknown> : {};
  for (const red of Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]) {
    const c = cs[red]; if (!c || typeof c !== "object") continue;
    const cc = c as Record<string, unknown>;
    const horas = [...new Set((Array.isArray(cc.horas) ? cc.horas : []).map(h => String(h).trim()).filter(h => HORA.test(h)))].sort().slice(0, MAX_CUPOS_CANAL);
    const modo = cc.modo === "revision" || cc.modo === "juez" || cc.modo === "directo" ? cc.modo : undefined;
    const preferidas = (Array.isArray(cc.preferidas) ? cc.preferidas : []).map(h => String(h).trim()).filter(h => horas.includes(h));
    const compartida = String(cc.compartida ?? "").trim().slice(0, 80);      // id de una cuenta existente (selector), o la etiqueta de 0.36.24/25
    if (horas.length || modo) canales[red] = { horas, ...(modo ? { modo } : {}), ...(preferidas.length ? { preferidas: [...new Set(preferidas)].sort() } : {}), ...(compartida ? { compartida } : {}) };
  }
  const out: CadenciaBot = { canales };
  if (o.toleranciaMin !== undefined) out.toleranciaMin = entero(o.toleranciaMin, 5, 720, TOLERANCIA_MIN);
  if (o.diasEnEspera !== undefined) out.diasEnEspera = entero(o.diasEnEspera, 1, 14, DIAS_EN_ESPERA);
  if (o.anticipacionMin !== undefined) out.anticipacionMin = entero(o.anticipacionMin, 0, 1440, ANTICIPACION_MIN);
  const d = o.destino as Record<string, unknown> | undefined;
  const url = d && typeof d === "object" ? urlValida(String(d.url ?? "")) : undefined;
  if (url) out.destino = { url, ...(String(d!.campana ?? "").trim() ? { campana: String(d!.campana).trim().slice(0, 60) } : {}) };
  return out;
}
const urlValida = (v: string): string | undefined => { const t = v.trim(); if (!t) return undefined; try { const u = new URL(t); return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined; } catch { return undefined; } };

/** Modo con que se decide la publicación en ESE canal. */
export function modoDeCanal(bot: { publicacion?: unknown; cadencia?: CadenciaBot }, red: RedVideo): ModoPublicacion {
  // 2026-11-28: «juez» en el canal LinkedIn era un camino para que LinkedIn saliera aprobado por otra IA sin ti; cuenta como revisión humana
  // (igual que un bot por juez). «Directo» sigue siendo decisión explícita tuya (lo eliges en la sección Cadencia del bot).
  const propio = bot.cadencia?.canales[red]?.modo; if (propio) return red === "linkedin" && propio === "juez" ? "revision" : propio;
  const delBot = modoPublicacion(bot.publicacion);
  // LinkedIn = aprobación humana por defecto en todo bot con cadencia y en todo bot por juez (el juez es otra IA, no tú). Un bot que TÚ pusiste en
  // «Publicar directamente» y sin cadencia conserva su modo (decisión explícita tuya); en su sección Cadencia puedes fijar LinkedIn por canal.
  return red === "linkedin" && (bot.cadencia || delBot === "juez") ? "revision" : delBot;
}
export const horasDe = (c: CadenciaBot | undefined, red: RedVideo): string[] => c?.canales[red]?.horas ?? [];
/** Canales con cupos (al menos una hora). */
export const canalesConCupos = (c: CadenciaBot | undefined): RedVideo[] => (Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).filter(r => horasDe(c, r).length > 0);
/**
 * ¿Esta red de una pieza NO sale en el momento de producirla y pasa a la cola de cupos? Sí cuando el canal tiene cupos, o cuando su modo exige
 * revisión humana y el bot no publica con revisión (p. ej. LinkedIn de un bot por juez): así LinkedIn nunca sale solo.
 */
export function canalEnCola(bot: { publicacion?: unknown; cadencia?: CadenciaBot }, red: RedVideo): boolean {
  // 2026-11-28 (QA): la cola de cupos SOLO con cadencia en ese canal. Sin cadencia, un canal con revisión humana (LinkedIn de un bot por juez)
  // va a la revisión normal de la bandeja (`revisionHumanaDeCanal`): visible y publicable a mano, nunca a una cola que nadie drena.
  return horasDe(bot.cadencia, red).length > 0;
}
/** ¿Este canal exige tu revisión aunque el bot publicaría sin ella (juez o directo)? Sin cadencia, va a la bandeja de Publicaciones como revisión normal. */
export function revisionHumanaDeCanal(bot: { publicacion?: unknown; cadencia?: CadenciaBot }, red: RedVideo): boolean {
  return modoDeCanal(bot, red) === "revision" && modoPublicacion(bot.publicacion) !== "revision";
}
/** ¿Necesita aprobación de la persona la pieza de este canal? (revisión humana, o juez sin dictamen aprobado). */
export function requierePersona(bot: { publicacion?: unknown; cadencia?: CadenciaBot }, red: RedVideo, aprobadaPorJuez: boolean): boolean {
  const m = modoDeCanal(bot, red);
  return m === "revision" || (m === "juez" && !aprobadaPorJuez);
}
export const cuposDiarios = (c: CadenciaBot | undefined): number => Math.max(0, ...canalesConCupos(c).map(r => horasDe(c, r).length));
export const topeEnEspera = (c: CadenciaBot | undefined): number => (c?.diasEnEspera ?? DIAS_EN_ESPERA) * Math.max(1, cuposDiarios(c));

// ---------------------------------------------------------------- hora de Chile (con su cambio de hora)
const fmt = new Map<string, Intl.DateTimeFormat>();
function partes(t: number, zona: string) {
  let f = fmt.get(zona);
  if (!f) { f = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }); fmt.set(zona, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
/** Fecha local «AAAA-MM-DD» de un instante. */
export function fechaLocal(t: Date | number, zona = ZONA_CHILE): string {
  const p = partes(+t, zona); return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}
const desfase = (t: number, zona: string) => { const p = partes(t, zona); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000; };
/** Instante (ms UTC) de una fecha y hora LOCALES. Una hora que no existe (salto de primavera) cae en la siguiente hora válida. */
export function instanteLocal(fecha: string, hora: string, zona = ZONA_CHILE): number {
  const [y, m, d] = fecha.split("-").map(Number), [h, mi] = hora.split(":").map(Number);
  const ingenuo = Date.UTC(y, m - 1, d, h, mi);
  // dos candidatos: con el desfase de 12 h antes y de 12 h después. Hora repetida (otoño) = la primera; hora inexistente (primavera) = la siguiente válida.
  const cands = [ingenuo - desfase(ingenuo - 12 * 3_600_000, zona), ingenuo - desfase(ingenuo + 12 * 3_600_000, zona)];
  const ok = cands.filter(t => { const p = partes(t, zona); return p.y === y && p.m === m && p.d === d && p.h === h && p.mi === mi; });
  return ok.length ? Math.min(...ok) : Math.max(...cands);
}
/** La fecha local anterior (para los cupos de anoche cuya ventana cruza la medianoche). */
export function fechaAnterior(fecha: string): string { const [y, m, d] = fecha.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10); }

// ---------------------------------------------------------------- cupos del día
export interface Cupo { botId: string; red: RedVideo; fecha: string; indice: number; hora: string; inicio: number; fin: number; clave: string }
export const claveCupo = (botId: string, red: RedVideo, fecha: string, indice: number) => `${botId}|${red}|${fecha}|${indice}`;
/** Los cupos de un bot en una fecha local, con su ventana [inicio, fin]. */
export function cuposDelDia(botId: string, c: CadenciaBot | undefined, fecha: string, zona = ZONA_CHILE): Cupo[] {
  const tol = (c?.toleranciaMin ?? TOLERANCIA_MIN) * 60_000;
  return canalesConCupos(c).flatMap(red => horasDe(c, red).map((hora, indice) => {
    const inicio = instanteLocal(fecha, hora, zona);
    return { botId, red, fecha, indice, hora, inicio, fin: inicio + tol, clave: claveCupo(botId, red, fecha, indice) };
  }));
}
export interface BotDeCuenta { id: string; name: string; cadencia?: CadenciaBot; /** Cuenta de destino por red (id de la cuenta de la marca o del notificador). Sin ella, el bot no comparte cupos. */ cuentas?: Partial<Record<RedVideo, string>>;
  /** 2026-11-28: el bot no tiene marca. NUNCA comparte cupos con otro bot (ni por la etiqueta «compartida»): sus cupos son solo suyos (`bot:<id>`). */ sinMarca?: boolean }
/** Un cupo de una CUENTA de destino: `orden` = bots que pueden tomarlo, el titular primero. */
export interface CupoCuenta { clave: string; red: RedVideo; cuenta: string; fecha: string; hora: string; inicio: number; fin: number; orden: string[]; /** Claves viejas (por etiqueta) del mismo cupo. */ legadas?: string[] }
/**
 * Identidad del destino para repartir cupos : la cuenta REAL que resuelve el bot (`cuentas[red]`: autor/URN de LinkedIn o id de
 * la cuenta). La etiqueta «compartida» (elegida de un selector de cuentas) es solo respaldo cuando el host no pudo resolver la cuenta real.
 */
export const cuentaDeBot = (b: BotDeCuenta, red: RedVideo) => { if (b.sinMarca) return `bot:${b.id}`; if (b.cuentas?.[red]) return b.cuentas[red]!; const g = b.cadencia?.canales[red]?.compartida; return g ? `compartida:${g}` : `bot:${b.id}`; };
/**
 * Otras identidades con que pudo anotarse el MISMO cupo hoy. La clave lleva la cuenta (`cuentaEfectiva`), y esa cambia a mitad de día cuando se autoriza una cuenta
 * (de «bot:id» o «compartida:etiqueta» a la cuenta real) o cuando otro bot del perfil la resuelve y los demás la adoptan: cada forma vieja de la clave sigue contando,
 * así el cupo ya usado no se repite ni se pierde. Incluye las claves por etiqueta de 0.36.24/0.36.25, PERO solo si la etiqueta adoptada apunta a la cuenta de ESTE
 * grupo: dos grupos con cuentas reales distintas y la misma etiqueta no se disputan la clave `compartida:<etiqueta>` (el primero la reclamaba y el otro perdía su cupo sin aviso).
 */
const clavesLegadas = (bots: readonly BotDeCuenta[], red: RedVideo, fecha: string, hora: string, cuentaGrupo: string, adoptada: ReadonlyMap<string, string>) => {
  const etiquetaEsDelGrupo = (b: BotDeCuenta) => { const g = b.cadencia?.canales[red]?.compartida; return !g || (adoptada.get(`${red}|${g}`) ?? `compartida:${g}`) === cuentaGrupo; };
  return [...new Set(bots.flatMap(b => b.sinMarca ? [] : [b.cuentas?.[red], etiquetaEsDelGrupo(b) ? cuentaDeBot({ ...b, cuentas: undefined }, red) : undefined]).filter((x): x is string => !!x))].map(cuenta => `${red}|${cuenta}|${fecha}|${hora}`);
};
const diaN = (fecha: string) => Math.floor(Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)) / 86_400_000);
/**
 * Cupos del día POR CUENTA de destino: dos bots sobre la misma cuenta de LinkedIn suman las horas distintas (08:30 y 20:30 → 2 cupos, no 4).
 * Titular de cada hora: el bot que la tiene en «preferidas»; si nadie, turno rotativo por día entre los bots que tienen esa hora (justo en el tiempo).
 */
export function cuposDeCuentas(bots: readonly BotDeCuenta[], fecha: string, zona = ZONA_CHILE): CupoCuenta[] {
  const grupos = new Map<string, { red: RedVideo; cuenta: string; bots: BotDeCuenta[] }>();
  // Un mismo perfil no se parte en dos: si un bot no pudo resolver su cuenta real (notificador sin autor, cuenta sin autorizar) pero comparte etiqueta
  // con otro que sí la resolvió, adopta esa cuenta. Sin esto salían 4 cupos al día en vez de 2.
  const adoptada = new Map<string, string>();
  for (const b of bots) if (!b.sinMarca) for (const red of canalesConCupos(b.cadencia)) { const g = b.cadencia?.canales[red]?.compartida, real = b.cuentas?.[red]; if (g && real && !adoptada.has(`${red}|${g}`)) adoptada.set(`${red}|${g}`, real); }
  // un bot SIN marca no adopta ni presta cuenta: sus cupos son solo suyos (r4: Lia, Nieve, bruno y «muestra de audio» heredaban el perfil de lunita y Homura)
  const cuentaEfectiva = (b: BotDeCuenta, red: RedVideo) => b.sinMarca ? cuentaDeBot(b, red) : b.cuentas?.[red] ?? adoptada.get(`${red}|${b.cadencia?.canales[red]?.compartida ?? ""}`) ?? cuentaDeBot(b, red);
  for (const b of bots) for (const red of canalesConCupos(b.cadencia)) {
    const cuenta = cuentaEfectiva(b, red), k = `${red}|${cuenta}`;
    const g = grupos.get(k) ?? { red, cuenta, bots: [] }; g.bots.push(b); grupos.set(k, g);
  }
  const out: CupoCuenta[] = [];
  for (const [k, g] of grupos) {
    const lista = [...g.bots].sort((a, b) => a.id.localeCompare(b.id));
    const horas = [...new Set(lista.flatMap(b => horasDe(b.cadencia, g.red)))].sort();
    const tol = Math.min(...lista.map(b => b.cadencia?.toleranciaMin ?? TOLERANCIA_MIN)) * 60_000;
    horas.forEach((hora, i) => {
      const con = lista.filter(b => horasDe(b.cadencia, g.red).includes(hora));
      const pref = con.find(b => b.cadencia?.canales[g.red]?.preferidas?.includes(hora));
      const titular = pref ?? con[(i + diaN(fecha)) % con.length];
      const inicio = instanteLocal(fecha, hora, zona);
      const legadas = clavesLegadas(con, g.red, fecha, hora, g.cuenta, adoptada).filter(x => x !== `${k}|${fecha}|${hora}`);
      out.push({ clave: `${k}|${fecha}|${hora}`, red: g.red, cuenta: g.cuenta, fecha, hora, inicio, fin: inicio + tol, orden: [titular.id, ...con.filter(b => b !== titular).map(b => b.id)], ...(legadas.length ? { legadas } : {}) });
    });
  }
  return out.sort((a, b) => a.inicio - b.inicio || a.clave.localeCompare(b.clave));
}
/**
 * Cuándo produce un bot que no tiene horario propio: una corrida por cupo del canal con más cupos, `anticipacionMin` antes de cada uno
 * (una pieza sirve a todos los canales). Devuelve las horas locales de producción del día.
 */
export function horasDeProduccion(c: CadenciaBot | undefined, fecha: string, zona = ZONA_CHILE): Array<{ indice: number; inicio: number; clave: string }> {
  const propias = (r: RedVideo) => c?.canales[r]?.preferidas?.length ? c.canales[r]!.preferidas! : horasDe(c, r);   // en cuenta compartida produce para SUS turnos
  const rojo = canalesConCupos(c).sort((a, b) => propias(b).length - propias(a).length)[0];
  if (!rojo) return [];
  const ant = (c?.anticipacionMin ?? ANTICIPACION_MIN) * 60_000;
  return propias(rojo).map((h, indice) => ({ indice, inicio: instanteLocal(fecha, h, zona) - ant, clave: `prod|${fecha}|${indice}` }));
}
export interface PlanProduccion { cuposDiarios: number; corridasDiarias: number; tope: number; enEspera: number; producir: boolean; motivo?: string }
/** ¿Produce ahora? No, si ya hay en espera tantas piezas como el tope (2 días de cupos por defecto): no se gasta IA en lo que nadie aprobó. */
export function planProduccion(c: CadenciaBot | undefined, enEspera: number): PlanProduccion {
  const cupos = cuposDiarios(c), tope = topeEnEspera(c);
  const lleno = enEspera >= tope;
  return { cuposDiarios: cupos, corridasDiarias: cupos, tope, enEspera, producir: cupos > 0 && !lleno, ...(lleno ? { motivo: `Ya hay ${enEspera} piezas en espera (tope ${tope}): no produce hasta que salgan o las descartes.` } : cupos ? {} : { motivo: "Sin cupos configurados." }) };
}

// ---------------------------------------------------------------- enlace de destino medible
/** Agrega al final del texto el enlace de destino con UTM (una sola vez). No en Instagram ni TikTok; no si el texto ya trae ese enlace. Pura. */
export function conEnlaceDestino(texto: string, red: RedVideo, destino: { url: string; campana?: string } | undefined, campanaPorDefecto = ""): string {
  if (!destino?.url || REDES_SIN_ENLACE.includes(red)) return texto;
  let u: URL; try { u = new URL(destino.url); } catch { return texto; }
  const base = (u.host + u.pathname).replace(/\/$/, "").toLowerCase();
  const enTexto = (texto.match(/https?:\/\/[^\s)]+/gi) ?? []).some(x => { try { const v = new URL(x); return (v.host + v.pathname).replace(/\/$/, "").toLowerCase() === base; } catch { return false; } });
  if (enTexto) return texto;
  const campana = slug(destino.campana || campanaPorDefecto) || "pradera";
  u.searchParams.set("utm_source", red); u.searchParams.set("utm_medium", "social"); u.searchParams.set("utm_campaign", campana);
  const t = texto.replace(/\s+$/, "");
  return t ? `${t}\n\n${u.href}` : u.href;
}
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

// ---------------------------------------------------------------- migración suave
/** Marcas en globalState (patrón grupoHomuraInicializado): lo que la migración DA corre UNA sola vez, y la REPARACIÓN (quitar) también UNA sola vez, con su propia marca. */
export const MIGRACION_CADENCIA_HECHA = "cadenciaInicialHecha";
/** Marca de la reparación: quien ya tenía `cadenciaInicialHecha` (0.36.25) igual la corre una vez; después nunca, así una cadencia idéntica a la de migración que la persona dejó a propósito no se borra. */
export const MIGRACION_CADENCIA_REPARADA = "cadenciaReparadaHecha";
/**
 * 2026-11-28 (reincidencia del «bruno»): la reparación de 0.36.25 perdonaba a quien «comparte la cuenta real de LinkedIn», y un bot SIN marca resolvía
 * el autor global del notificador (el mismo perfil de lunita y Homura): Lia, Nieve, bruno y «muestra de audio» se quedaron con la cadencia y la cola los
 * lanzó. Esta segunda reparación corre UNA vez con su propia marca y quita la cadencia intacta de migración a todo bot que no sea de las plantillas titulares.
 */
export const MIGRACION_CADENCIA_REPARADA_V2 = "cadenciaReparadaV2";
/** Plantillas de los cuatro bots de la cuenta personal de LinkedIn. SOLO por id de plantilla: por nombre entraba cualquier bot llamado igual (un bot objetivo «bruno», manual y sin horario, quedó produciendo solo dos veces al día). */
const PLANTILLAS_CON_TURNO: Record<string, string> = { "lunita-ia-explicada": "08:30", "video-diario-tecnologia": "20:30" };
const PLANTILLAS_SIN_TURNO = ["bruno-taller", "canelo-arquitectura"];
const esDeLaCuentaPersonal = (b: { template?: { id: string } }) => !!b.template && (b.template.id in PLANTILLAS_CON_TURNO || PLANTILLAS_SIN_TURNO.includes(b.template.id));
/** La cadencia tal cual la dejó la migración (nadie la editó): solo LinkedIn, 08:30 y 20:30, revisión, cuenta «linkedin-personal». */
export function esCadenciaDeMigracion(c: unknown): boolean {
  const canales = (c as CadenciaBot | undefined)?.canales as Record<string, { horas?: string[]; modo?: string; compartida?: string }> | undefined;
  if (!canales) return false;
  const claves = Object.keys(canales), l = canales.linkedin;
  return claves.length === 1 && !!l && l.compartida === "linkedin-personal" && l.modo === "revision" && Array.isArray(l.horas) && l.horas.join() === "08:30,20:30";
}
/**
 * Valores iniciales de la cadencia :
 *  - DAR (una sola vez, la marca la pone extension.ts): SOLO los bots de las plantillas titulares, por id de plantilla (lunita 08:30 y Homura 20:30 titulares;
 *    Bruno y Canelo sin turno). Nunca por nombre y nunca por «comparte la cuenta de LinkedIn»: esa puerta (r4) dejaba entrar a cualquier bot sin marca,
 *    porque sin marca la cuenta es el autor global del notificador, el mismo perfil de lunita y Homura.
 *  - QUITAR (con su marca; ver `planMigracionCadencia`): la cadencia intacta de migración de todo bot que no es de esas plantillas.
 * `cadencia: undefined` = quitar. Solo bots sin cadencia reciben; lo editado por la persona (otra hora, otra etiqueta, turno, otro canal) se respeta.
 */
export function migracionCadencia(bots: ReadonlyArray<{ id: string; name: string; cadencia?: unknown; template?: { id: string } }>): Array<{ id: string; cadencia: CadenciaBot | undefined }> {
  const canal = (turno?: string): CadenciaBot => ({ canales: { linkedin: { horas: ["08:30", "20:30"], modo: "revision" as const, ...(turno ? { preferidas: [turno] } : {}), compartida: "linkedin-personal" } } });
  const dar = bots.filter(b => b.cadencia === undefined && esDeLaCuentaPersonal(b)).map(b => ({ id: b.id, cadencia: canal(PLANTILLAS_CON_TURNO[b.template!.id]) }));
  const quitar = bots.filter(b => !esDeLaCuentaPersonal(b) && esCadenciaDeMigracion(b.cadencia)).map(b => ({ id: b.id, cadencia: undefined }));
  return [...dar, ...quitar];
}
export interface MarcasMigracionCadencia { dado?: boolean; reparado?: boolean; reparadoV2?: boolean }
/**
 * Qué aplicar al arrancar: DAR solo si `dado` aún no está marcado y QUITAR solo si falta alguna de las reparaciones (`reparado` de 0.36.25 o `reparadoV2` de r4);
 * las tres marcas quedan puestas después. Pura: la extensión guarda las marcas en globalState. Con las tres puestas no devuelve nada (jamás vuelve a tocar
 * la cadencia que dejó la persona, aunque sea idéntica a la de migración).
 */
export function planMigracionCadencia(bots: Parameters<typeof migracionCadencia>[0], hechas: MarcasMigracionCadencia): { cambios: Array<{ id: string; cadencia: CadenciaBot | undefined }>; dado: true; reparado: true; reparadoV2: true } {
  const fin = { dado: true, reparado: true, reparadoV2: true } as const;
  if (hechas.dado && hechas.reparado && hechas.reparadoV2) return { cambios: [], ...fin };
  const quitar = !hechas.reparado || !hechas.reparadoV2;
  const cambios = migracionCadencia(bots).filter(p => (p.cadencia === undefined ? quitar : !hechas.dado));
  return { cambios, ...fin };
}
/** Al copiar un bot a otra marca la cadencia NO se hereda (etiqueta, turnos, enlace): nace sin cupos. */
export const cadenciaDeCopia = (): CadenciaBot => ({ canales: {} });

// ---------------------------------------------------------------- agenda de hoy (lo que pinta la pantalla)
export type EstadoCupo = "enviado" | "pendiente" | "hueco" | "esperando-aprobacion" | "enviando" | "fallido" | "incierto";
export interface RegistroCupo { estado: "enviando" | "enviado" | "hueco" | "fallido" | "incierto"; at: string; piezaId?: string; titulo?: string; motivo?: string; resultado?: string; enlace?: string;
  /** Bot que tomó el cupo y bot titular (cuenta compartida): distintos = el titular no tenía pieza aprobada y lo cedió. */ botId?: string; titular?: string; cedido?: string }
export interface PiezaAgenda { id: string; botId: string; red: RedVideo; /** Corrida de la pieza (bot + corrida = la ficha de Publicaciones). */ runId?: string; titulo?: string; texto: string; /** Medio principal: video (Homura) o imagen (láminas de lunita). */ tipo?: "video" | "imagen" | "texto"; alt?: string; /** Su bot ya no tiene cupos en este canal (quedó en la cola en 0.36.24): al aprobarla se publica de inmediato, con confirmación. */ sinCupo?: boolean; requierePersona: boolean; /** «auto» = el modo automático del canal (src/confianza.ts) la dejó salir sola: el juez la aprobó sin observaciones y con revisión visual. */ aprobadaPor?: "persona" | "juez" | "directo" | "auto"; at: string; aprobadaEn?: string; estado: "espera" | "enviando" | "enviada" | "descartada" | "fallida"; motivo?: string; src?: string; /** La persona editó el texto al aprobar: el envío no vuelve a agregar el enlace de destino que haya quitado. */ textoEditado?: boolean }
export interface FilaAgenda { clave: string; botId: string; bot: string; red: RedVideo; hora: string; estado: EstadoCupo; texto: string; piezaId?: string; titulo?: string; enlace?: string }
export interface AgendaVista { fecha: string; filas: FilaAgenda[]; espera: PiezaAgenda[]; archivadas: string[] }
export const elegible = (p: PiezaAgenda) => p.estado === "espera" && (p.requierePersona ? p.aprobadaPor === "persona" : !!p.aprobadaPor);
/** Un cupo CEDIDO (el titular no tenía pieza) solo toma piezas aprobadas en las últimas horas, para no publicar algo ya viejo. */
export const HORAS_CEDIDO = 24;
/** Una aprobación que no salió en este plazo vence: la pieza vuelve a «esperando tu aprobación» con el motivo visible. */
export const HORAS_VENCE_APROBACION = 48;
export const MOTIVO_APROBACION_VENCIDA = `Tu aprobación venció: pasaron más de ${HORAS_VENCE_APROBACION} horas sin cupo. Revísala y apruébala de nuevo si sigue vigente.`;
export const aprobacionVencida = (p: PiezaAgenda, ahora: number) => p.estado === "espera" && !!p.aprobadaPor && !!p.aprobadaEn && ahora - Date.parse(p.aprobadaEn) > HORAS_VENCE_APROBACION * 3_600_000;
/** Orden de salida: la más antigua aprobada primero. */
export const ordenSalida = (a: PiezaAgenda, b: PiezaAgenda) => Date.parse(a.aprobadaEn ?? a.at) - Date.parse(b.aprobadaEn ?? b.at) || a.id.localeCompare(b.id);
/**
 * Qué pieza toma un cupo de cuenta: la aprobada más antigua del TITULAR; si no tiene, la del siguiente bot de la cuenta (queda `cedido`).
 * La usan el publicador y la agenda: lo que la agenda dice que saldrá es lo que sale.
 */
export function elegirParaCupo<P extends PiezaAgenda>(c: Pick<CupoCuenta, "red" | "orden">, espera: readonly P[], excluir: ReadonlySet<string> = new Set(), sinCanal: ReadonlySet<string> = new Set(), ahora = Date.now()): { pieza?: P; botId: string; cedido?: string } {
  const vigente = (x: P) => !aprobacionVencida(x, ahora);
  const reciente = (x: P) => !x.aprobadaEn || ahora - Date.parse(x.aprobadaEn) <= HORAS_CEDIDO * 3_600_000;
  const de = (ids: readonly string[], cedido: boolean) => espera.filter(x => ids.includes(x.botId) && !sinCanal.has(x.botId) && x.red === c.red && elegible(x) && vigente(x) && (!cedido || reciente(x)) && !excluir.has(x.id)).sort(ordenSalida)[0];
  const p = de([c.orden[0]], false) ?? de(c.orden.slice(1), true);
  return p ? { pieza: p, botId: p.botId, ...(p.botId !== c.orden[0] ? { cedido: c.orden[0] } : {}) } : { botId: c.orden[0] };
}
/**
 * El próximo cupo de un bot en una red (hoy o mañana) aún sin usar: lo que dice la ficha («Espera su cupo 20:30») y el aviso del IDE («apruébala antes de las 22:00»).
 */
export function proximoCupo(bots: readonly BotDeCuenta[], botId: string, red: RedVideo, ahora: number, cupos: Readonly<Record<string, RegistroCupo>>, zona = ZONA_CHILE): { hora: string; hasta: string; manana: boolean } | undefined {
  const hoy = fechaLocal(ahora, zona), manana = fechaLocal(ahora + 86_400_000, zona);
  for (const fecha of [hoy, manana]) for (const c of cuposDeCuentas(bots, fecha, zona)) {
    if (c.red !== red || !c.orden.includes(botId) || ahora > c.fin || cupos[c.clave] || c.legadas?.some(k => cupos[k])) continue;
    return { hora: c.hora, hasta: horaLocal(c.fin, zona), manana: fecha !== hoy };
  }
  return undefined;
}
/** Hora local «HH:MM» de un instante (Chile). */
export function horaLocal(t: number, zona = ZONA_CHILE): string { const p = partes(t, zona); return `${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`; }
/** Agenda de hoy: por cupo de cuenta, enviado (con enlace) / pendiente (con la pieza que saldrá) / hueco (con motivo) / esperando tu aprobación. */
export function agendaDeHoy(o: { ahora: Date; bots: ReadonlyArray<BotDeCuenta & { publicacion?: unknown; archivada?: string }>; cupos: Readonly<Record<string, RegistroCupo>>; espera: readonly PiezaAgenda[]; zona?: string }): AgendaVista {
  const fecha = fechaLocal(o.ahora, o.zona), filas: FilaAgenda[] = [], archivadas: string[] = [];
  for (const b of o.bots) if (b.archivada && canalesConCupos(b.cadencia).length) archivadas.push(`${b.name}: la marca «${b.archivada}» está archivada; ningún cupo corre.`);
  const activos = o.bots.filter(b => !b.archivada), nombre = (id?: string) => o.bots.find(b => b.id === id)?.name ?? id ?? "";
  const tomadas = new Set<string>();
  for (const c of cuposDeCuentas(activos, fecha, o.zona)) {
    const r = o.cupos[c.clave] ?? c.legadas?.map(k => o.cupos[k]).find(Boolean), titular = activos.find(b => b.id === c.orden[0])!;
    const base = { clave: c.clave, red: c.red, hora: c.hora };
    const conPersona = c.red === "linkedin" || modoDeCanal(titular, c.red) === "revision" ? " Sale solo lo que apruebes." : "";
    const compartida = c.orden.length > 1 ? ` Cuenta compartida: turno de ${titular.name}.` : "";
    if (r) { const quien = r.botId ?? c.orden[0]; filas.push({ ...base, botId: quien, bot: nombre(quien), estado: r.estado, piezaId: r.piezaId, titulo: r.titulo, enlace: r.enlace, texto: (r.estado === "enviado" ? `Enviado${r.titulo ? `: «${r.titulo}»` : ""}.` : r.estado === "hueco" ? `Hueco: ${r.motivo ?? "sin motivo"}.` : r.estado === "enviando" ? "Enviando ahora." : `${r.estado === "incierto" ? "Resultado incierto" : "Falló"}: ${r.motivo ?? ""} Revisa la red antes de reintentar.`) + (r.cedido ? ` ${nombre(r.cedido)} no tenía pieza aprobada: lo tomó ${nombre(quien)}.` : "") }); continue; }
    const e = elegirParaCupo(c, o.espera, tomadas, new Set(), +o.ahora);
    if (e.pieza) { tomadas.add(e.pieza.id); filas.push({ ...base, botId: e.botId, bot: nombre(e.botId), estado: "pendiente", piezaId: e.pieza.id, titulo: e.pieza.titulo, texto: `Saldrá «${e.pieza.titulo || "pieza sin título"}».${e.cedido ? ` ${nombre(e.cedido)} no tiene pieza aprobada: lo toma ${nombre(e.botId)}.` : ""}${conPersona}` }); continue; }
    const porAprobar = o.espera.filter(p => c.orden.includes(p.botId) && p.red === c.red && p.estado === "espera" && p.requierePersona && p.aprobadaPor !== "persona").length;
    const hasta = horaLocal(c.fin, o.zona), abierta = +o.ahora >= c.inicio;
    filas.push({ ...base, botId: titular.id, bot: titular.name, estado: porAprobar ? "esperando-aprobacion" : "pendiente", texto: (porAprobar ? `Esperando tu aprobación hasta las ${hasta} (${porAprobar} ${porAprobar === 1 ? "pieza" : "piezas"} en espera).` : abierta ? `Sin pieza todavía: el cupo espera hasta las ${hasta}; si no llega, quedará hueco.` : "Todavía no hay pieza aprobada: si no llega, quedará hueco.") + conPersona + compartida });
  }
  filas.sort((a, b) => a.hora.localeCompare(b.hora) || a.bot.localeCompare(b.bot));
  return { fecha, filas, espera: o.espera.filter(p => p.estado === "espera" || p.estado === "fallida"), archivadas };
}
