import { esMotivoSinPunto, esRegistroPregunta, preguntaDeMotivo, NOMBRES_REDES_VIDEO, type EstadoPublicacion, type PublicacionVista, type RedVideo } from "../src/publicaciones";
import { rotuloCupo, textoCupo, tituloDePieza } from "../src/publicacionesUnificada";

export const estados: Record<EstadoPublicacion, string> = {
  pendiente: "Necesita tu revisión", aprobada: "Procesando la aprobación", publicando: "Enviando",
  publicada: "Publicada", preparada: "Lista para publicación manual", incompleta: "Envío incompleto",
  rechazada: "Rechazada", error: "Revisar el resultado", ajustes: "Requiere ajustes",
  corregida: "Edición aprobada por el juez", "sin-conexion": "Falta conexión",
};

export interface FichaPublicacion {
  id: string;
  titulo: string;
  bot: string;
  at: string;
  registros: PublicacionVista[];
  entregas: PublicacionVista[];
  revisiones: PublicacionVista[];
  previa?: PublicacionVista;
  pendiente: boolean;
  resumen: string;
}

/** «Marca · cuenta» con que salió (o sale) un registro; vacío si no las tiene (registros anteriores). */
export function marcaYCuenta(p: Pick<PublicacionVista, "marcaNombre" | "cuentaNombre">): string {
  return [p.marcaNombre, p.cuentaNombre].map(x => x?.trim()).filter(Boolean).join(" · ");
}

function hashAprobado(p: PublicacionVista) {
  // Las revisiones anteriores guardaban el dictamen en el motivo y conservaban el MP4 observado.
  return p.hashAprobado || p.motivo?.match(/Edición aprobada SHA-256 ([a-f0-9]{64})$/i)?.[1];
}

function claveMaterial(p: PublicacionVista) {
  if (p.estado === "corregida") return hashAprobado(p);
  if (p.estado === "ajustes") return "produccion:" + p.stepId;
  const video = p.medios.find(m => m.tipo === "video");
  if (video) return video.hash;
  if (p.medios.length && p.medios.every(m => m.hash)) return JSON.stringify(p.medios.map(m => m.hash));
  return undefined;
}

function crearFicha(registros: PublicacionVista[]): FichaPublicacion {
  const ordenados = [...registros].sort((a,b) => Date.parse(a.at) - Date.parse(b.at));
  const revisiones = ordenados.filter(p => p.estado === "ajustes" || p.estado === "corregida");
  // Una entrega por tarjeta + red + cuenta: el último registro manda; uno sin cuenta (viejo o bloqueo) cede ante el de una cuenta y la reemplaza a todas.
  const destinos = new Map<string, Map<string, PublicacionVista>>();
  for (const p of ordenados) {
    if (p.estado === "ajustes" || p.estado === "corregida" || p.retirada) continue;
    const clave = JSON.stringify([p.stepId,p.red]), porCuenta = destinos.get(clave) ?? new Map<string, PublicacionVista>();
    if (!p.cuentaId) porCuenta.clear(); else porCuenta.delete("");
    porCuenta.set(p.cuentaId ?? "", p);
    destinos.set(clave, porCuenta);
  }
  const entregas = [...destinos.values()].flatMap(m => [...m.values()]);   // una revisión retirada al cargar (duplicada, sin video) queda en el historial, no es una entrega
  const revision = revisiones.at(-1);
  const aprobado = revision?.estado === "corregida" ? hashAprobado(revision) : undefined;
  const candidatas = ordenados.filter(p => p.medios.length && (revision?.estado !== "corregida" ||
    !!aprobado && p.medios.some(m => m.tipo === "video" && m.hash === aprobado)));
  const previa = revision?.estado === "ajustes" ? revision :
    candidatas.sort((a,b) => b.medios.length - a.medios.length)[0];
  const ultima = ordenados.at(-1)!;
  const publicadas = entregas.filter(p => p.estado === "publicada").length;
  return {
    id: registros[0].id, bot: ultima.bot, at: ultima.at, registros, entregas, revisiones, previa,
    // nunca un nombre de archivo («0.png»): título de la pieza, si no la primera línea de su texto (src/publicacionesUnificada.ts)
    titulo: tituloDePieza(ordenados, revision?.titulo),
    pendiente: entregas.some(p => !["publicada","rechazada"].includes(p.estado)) || revision?.estado === "ajustes",
    resumen: entregas.length > 1 ? `${publicadas} de ${entregas.length} destinos publicados` :
      estadoRegistro(entregas[0] ?? revision ?? ultima),
  };
}

/** Las copias de cada conector tienen rutas y títulos propios. La corrida y los bytes identifican el mismo corte. */
export function agruparPublicaciones(items: readonly PublicacionVista[]): FichaPublicacion[] {
  const corridas = new Map<string, PublicacionVista[]>();
  for (const p of items) {
    const clave = JSON.stringify([p.botId,p.runId && p.runId !== "manual" ? p.runId : p.id]);
    if (!corridas.has(clave)) corridas.set(clave, []);
    corridas.get(clave)!.push(p);
  }
  const fichas: FichaPublicacion[] = [];
  for (const registros of corridas.values()) {
    const grupos = new Map<string, PublicacionVista[]>();
    const agregar = (clave: string, p: PublicacionVista) => {
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave)!.push(p);
    };
    const sinMaterial: PublicacionVista[] = [];
    for (const p of registros.filter(p => p.estado !== "sin-conexion")) {
      const clave = claveMaterial(p);
      if (clave) agregar(clave, p); else sinMaterial.push(p);
    }
    // Una pieza en ajustes y lo que salió de su mismo video (publicar «tal como está») son UNA pieza: el video del dictamen es el mismo de sus envíos.
    for (const [clave, piezas] of [...grupos]) {
      if (!clave.startsWith("produccion:")) continue;
      const h = piezas.find(p => p.estado === "ajustes")?.medios.find(m => m.tipo === "video")?.hash;
      if (h && grupos.has(h)) { piezas.push(...grupos.get(h)!); grupos.delete(h); }
    }
    const conMaterial = [...grupos.entries()];
    // 0.37.7: una revisión de una red SIEMPRE se muestra dentro de la pieza de su corrida (mismo bot + corrida), nunca como pieza suelta con el nombre de la tarjeta.
    // Sin video ni imagen propios (una revisión huérfana, un registro anterior) va con el título que coincida; si no hay, con la del mismo paso o, al final, con la más reciente.
    for (const p of sinMaterial) {
      const porTitulo = conMaterial.filter(([,piezas]) => !!p.titulo && piezas.some(r => r.titulo === p.titulo));
      const delPaso = conMaterial.filter(([,piezas]) => piezas.some(r => r.stepId === p.stepId));
      const masNueva = [...conMaterial].sort((a, b) => Math.max(...b[1].map(r => Date.parse(r.at))) - Math.max(...a[1].map(r => Date.parse(r.at))))[0];
      agregar(porTitulo.length === 1 ? porTitulo[0][0] : conMaterial.length === 1 ? conMaterial[0][0] : delPaso.length === 1 ? delPaso[0][0]
        : masNueva ? masNueva[0] : "sin-material:" + p.runId, p);
    }
    for (const p of registros.filter(p => p.estado === "sin-conexion")) {
      const candidatos = conMaterial.filter(([,piezas]) => piezas.some(r => r.titulo && r.titulo === p.titulo));
      // Un bloqueo legado carece de archivo. Si el título es ambiguo, mantenlo separado.
      const clave = candidatos.length === 1 ? candidatos[0][0] :
        !p.titulo && conMaterial.length === 1 ? conMaterial[0][0] :
        p.titulo && !candidatos.length ? "bloqueo:" + p.titulo : p.id;
      agregar(clave, p);
    }
    for (const grupo of grupos.values()) fichas.push(crearFicha(grupo));
  }
  return fichas.sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
}

// ---------------------------------------------------------------- lista: filtros y búsqueda (puras: la pantalla y los unitarios usan las mismas)
/** «revision» = pide tu autorización (bandeja, cola de cupos o una pieza que agotó sus vueltas con el juez); «cola» = aprobada, espera su cupo. */
export type EstadoFicha = "revision" | "ajustes" | "cola" | "publicadas" | "error" | "rechazada" | "otro";
/** Pestañas de la pantalla única: «Por autorizar» (lo que no terminó, primero lo que espera al autor), «Publicadas» (salió en algún canal) y «Todas». */
export type VistaFichas = "pendientes" | "publicadas" | "todas";
export type FechaFiltro = "" | "hoy" | "semana" | "mes";
export interface FiltroFichas { texto?: string; bot?: string; pradera?: string; estado?: EstadoFicha | ""; canal?: RedVideo | ""; fecha?: FechaFiltro; vista?: VistaFichas;
  /** «antiguas»: dentro de cada prioridad, la que más lleva esperando primero (bandeja «Por autorizar»). Sin dato: lo más nuevo primero. */ orden?: "antiguas" | "recientes";
  /** Solo los bots de este conjunto (filtro «Bots en automático»). */ bots?: ReadonlySet<string> }
export const ETIQUETA_ESTADO_FICHA: Record<Exclude<EstadoFicha, "otro">, string> = { revision: "Piden tu autorización", ajustes: "Con ajustes del juez", cola: "Aprobadas, esperan su cupo", publicadas: "Publicadas", error: "Con error", rechazada: "Rechazadas" };
export const ETIQUETA_FECHA: Record<Exclude<FechaFiltro, "">, string> = { hoy: "Hoy", semana: "Últimos 7 días", mes: "Últimos 30 días" };
const redPorNombre = (nombre: string): RedVideo | undefined => (Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).find(r => NOMBRES_REDES_VIDEO[r] === nombre);
const redDe = (p: Pick<PublicacionVista, "red" | "redElegida">): RedVideo | undefined => p.redElegida ?? redPorNombre(p.red);
/** Canales donde la pieza ya salió (registro «publicada»), sin importar si fue directo, por el juez o por una persona. */
export function canalesPublicados(f: Pick<FichaPublicacion, "registros">): RedVideo[] {
  const hechas = new Set(f.registros.filter(p => p.estado === "publicada").map(redDe).filter((r): r is RedVideo => !!r));
  return (Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[]).filter(r => hechas.has(r));
}
/** La pieza agotó sus vueltas con el juez y espera tu decisión (publicar igual, rechazar o editar). */
export const agotadaFicha = (f: Pick<FichaPublicacion, "registros" | "revisiones">) => f.revisiones.at(-1)?.estado === "ajustes" && [...f.registros].reverse().find(p => p.ciclo)?.ciclo?.estado === "necesita-revision";
/** ¿Pide tu autorización? Revisión pendiente en la bandeja, pieza de la cola que espera tu aprobación o pieza que agotó sus vueltas con el juez. */
export function pideAutorizacion(f: Pick<FichaPublicacion, "registros" | "revisiones">): boolean {
  // 0.37.13: una red que espera tu RESPUESTA (privacidad de TikTok, reconectar o conectar la cuenta) también te pide algo: no es un error
  return agotadaFicha(f) || f.registros.some(p => p.cupo ? p.cupo.estado === "por-aprobar" : p.estado === "pendiente" || p.estado === "incompleta" && !!p.retomable || esRegistroPregunta(p));
}
/** Estado dominante de la pieza para el filtro y el orden: lo que pide tu acción manda sobre lo ya publicado. */
export function estadoFicha(f: Pick<FichaPublicacion, "registros" | "revisiones">): EstadoFicha {
  if (agotadaFicha(f)) return "revision";
  if (f.revisiones.at(-1)?.estado === "ajustes") return "ajustes";
  if (f.registros.some(p => p.cupo ? p.cupo.estado === "fallida" : p.estado === "error" && !esRegistroPregunta(p) || p.estado === "incompleta" && !p.retomable)) return "error";
  if (pideAutorizacion(f)) return "revision";
  if (f.registros.some(p => p.cupo && (p.cupo.estado === "aprobada" || p.cupo.estado === "enviando"))) return "cola";
  if (f.registros.some(p => p.estado === "publicada")) return "publicadas";
  if (f.registros.some(p => p.estado === "rechazada")) return "rechazada";
  return "otro";
}
/** Orden de la lista: primero lo que espera al autor, luego lo que el juez corrige, lo que falló y lo que espera su cupo; dentro, lo más nuevo primero. */
const PRIORIDAD: Record<EstadoFicha, number> = { revision: 0, ajustes: 1, error: 2, cola: 3, otro: 4, publicadas: 5, rechazada: 6 };
/** Fecha con que se filtra y se cuenta «publicadas hoy / esta semana»: la del último envío publicado; sin ninguno, la de la pieza. */
export function fechaReferencia(f: Pick<FichaPublicacion, "registros" | "at">): number {
  const pub = f.registros.filter(p => p.estado === "publicada").map(p => Date.parse(p.publicadaEn ?? p.at)).filter(Number.isFinite);
  return pub.length ? Math.max(...pub) : Date.parse(f.at);
}
const DIA = 86_400_000;
const inicioDelDia = (ahora: number) => { const d = new Date(ahora); d.setHours(0, 0, 0, 0); return +d; };
export function dentroDeFecha(t: number, fecha: FechaFiltro | undefined, ahora = Date.now()): boolean {
  if (!fecha) return true;
  const desde = fecha === "hoy" ? inicioDelDia(ahora) : ahora - (fecha === "semana" ? 7 : 30) * DIA;
  return Number.isFinite(t) && t >= desde;
}
const normal = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Texto en que busca el buscador: título, bot y los textos de cada registro y canal. */
const textoBuscable = (f: FichaPublicacion, pradera = "") => normal([f.titulo, f.bot, pradera, ...f.registros.flatMap(p => [p.titulo, p.texto, p.tarjeta, ...(p.destinos ?? []).map(d => d.texto), ...Object.values(p.textos ?? {})])].join(" "));
/** `praderaDe`: id de la pradera de un bot (solo para el filtro de pradera). Devuelve la lista ya ordenada: primero lo que espera al autor. */
export function filtrarFichas(fichas: readonly FichaPublicacion[], o: FiltroFichas = {}, praderaDe: (botId: string) => string | undefined = () => undefined, ahora = Date.now(), praderaNombre?: (botId: string) => string): FichaPublicacion[] {
  const palabras = normal(o.texto).split(/\s+/).filter(Boolean);
  return fichas.filter(f => (!o.vista || o.vista === "todas" || (o.vista === "pendientes" ? f.pendiente : canalesPublicados(f).length > 0))
    && (!o.bot || f.registros[0].botId === o.bot)
    && (!o.bots || o.bots.has(f.registros[0].botId))
    && (!o.pradera || praderaDe(f.registros[0].botId) === o.pradera)
    && (!o.estado || estadoFicha(f) === o.estado)
    && (!o.canal || canalesPublicados(f).includes(o.canal) || f.registros.some(p => redDe(p) === o.canal || p.destinos?.some(d => d.id === o.canal)))
    && dentroDeFecha(fechaReferencia(f), o.fecha, ahora)
    && (!palabras.length || (t => palabras.every(w => t.includes(w)))(textoBuscable(f, praderaNombre?.(f.registros[0].botId)))))
    .map(f => ({ f, p: PRIORIDAD[estadoFicha(f)], t: o.orden === "antiguas" ? fechaEspera(f) : -fechaReferencia(f) }))
    .sort((a, b) => a.p - b.p || a.t - b.t)
    .map(x => x.f);
}
/** Desde cuándo espera la pieza: el registro más antiguo que sigue pidiendo algo (o el primero de la pieza). */
export function fechaEspera(f: Pick<FichaPublicacion, "registros" | "at">): number {
  const vivos = f.registros.filter(p => p.cupo ? p.cupo.estado !== "enviando" : ["pendiente", "incompleta", "ajustes", "error"].includes(p.estado));
  const ts = (vivos.length ? vivos : f.registros).map(p => Date.parse(p.at)).filter(Number.isFinite);
  return ts.length ? Math.min(...ts) : Date.parse(f.at);
}
/** «hace 5 min», «hace 3 h», «hace 2 d»: la edad corta de la fila. */
export function edadTexto(t: number, ahora = Date.now()): string {
  const m = Math.max(0, Math.round((ahora - t) / 60_000));
  if (!Number.isFinite(m)) return "";
  if (m < 1) return "recién";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 36) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}
/** Lo que dijo el juez de la pieza, corto y con texto (no solo color): la columna «juez» de la fila. Vacío = no pasó por el juez. */
export function estadoJuez(f: Pick<FichaPublicacion, "registros" | "revisiones">): { texto: string; corto: string; clase: "ok" | "warn" | "bad" | "" } {
  const rev = f.revisiones.at(-1), ciclo = [...f.registros].reverse().find(p => p.ciclo)?.ciclo;
  const sinVision = [rev?.motivo, ...(ciclo?.fallas ?? [])].some(t => /sin revisi[oó]n visual/i.test(t ?? ""));
  if (agotadaFicha(f)) return { texto: `Juez: agotó ${ciclo?.max ?? 4} vueltas`, corto: "Juez agotado", clase: "bad" };
  if (rev?.estado === "ajustes") return { texto: `Juez: ajustes${ciclo?.usadas ? ` · vuelta ${ciclo.usadas}/${ciclo.max}` : ""}`, corto: ciclo?.usadas ? `Juez ${ciclo.usadas}/${ciclo.max}` : "Ajustes", clase: "warn" };
  if (sinVision) return { texto: "Juez sin revisión visual", corto: "Sin visión", clase: "warn" };
  if (rev?.estado === "corregida" || ciclo?.estado === "limpia" || ciclo?.estado === "aceptada") return { texto: "Juez OK", corto: "Juez OK", clase: "ok" };
  return { texto: "", corto: "", clase: "" };
}
/** Chips de bots: SOLO los que tienen algo por autorizar, con su contador, el que más espera primero. */
export function botsConPendientes(fichas: readonly FichaPublicacion[]): Array<{ botId: string; bot: string; n: number }> {
  const m = new Map<string, { botId: string; bot: string; n: number }>();
  for (const f of fichas) if (f.pendiente) { const id = f.registros[0].botId, x = m.get(id) ?? { botId: id, bot: f.bot, n: 0 }; x.n++; m.set(id, x); }
  return [...m.values()].sort((a, b) => b.n - a.n || a.bot.localeCompare(b.bot));
}
/** Día local «AAAA-MM-DD» de un instante (agrupa la tabla de publicadas). */
export const diaDe = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** «Hoy», «Ayer» o «jue 26 nov»: el rótulo de un día de la tabla. */
export function rotuloDia(dia: string, ahora = Date.now()): string {
  if (dia === diaDe(ahora)) return "Hoy";
  if (dia === diaDe(ahora - DIA)) return "Ayer";
  const [y, mo, d] = dia.split("-").map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" });
}
export type FilaTabla = { tipo: "dia"; dia: string; n: number } | { tipo: "pieza"; f: FichaPublicacion };
/** La tabla de publicadas, por día (lo más nuevo arriba): un encabezado por día con cuántas salieron y luego sus piezas. */
export function filasPorDia(fichas: readonly FichaPublicacion[]): FilaTabla[] {
  const orden = [...fichas].sort((a, b) => fechaReferencia(b) - fechaReferencia(a)), out: FilaTabla[] = [];
  let actual = "", cab: Extract<FilaTabla, { tipo: "dia" }> | undefined;
  for (const f of orden) {
    const d = diaDe(fechaReferencia(f));
    if (d !== actual) { actual = d; cab = { tipo: "dia", dia: d, n: 0 }; out.push(cab); }
    cab!.n++; out.push({ tipo: "pieza", f });
  }
  return out;
}
/** Quién soltó una pieza publicada: «Tú», «Automático» o «El bot» (texto corto de la tabla). */
export function quienSolto(f: Pick<FichaPublicacion, "registros">): string {
  const o = new Set(f.registros.filter(p => p.estado === "publicada").map(p => p.origen));
  return [o.has("persona") ? "Tú" : "", o.has("auto") ? "Automático" : "", o.has("bot") ? "El bot" : ""].filter(Boolean).join(" + ") || "—";
}
/** Texto y clase de la tarjeta de la lista (texto: el estado no se dice solo con color). */
export function estadoTarjeta(f: FichaPublicacion): { clase: EstadoFicha; texto: string } {
  const clase = estadoFicha(f), nombres = (rs: Iterable<RedVideo | undefined>) => [...new Set([...rs].filter((r): r is RedVideo => !!r))].map(r => NOMBRES_REDES_VIDEO[r]).join(", ");
  const ciclo = [...f.registros].reverse().find(p => p.ciclo)?.ciclo;
  const cupo = f.registros.find(p => p.cupo?.estado === "por-aprobar")?.cupo ?? f.registros.find(p => p.cupo)?.cupo;
  const pendientes = f.registros.filter(p => !p.cupo && p.estado === "pendiente");
  const redesPend = nombres(pendientes.flatMap(p => p.destinos?.map(d => d.id) ?? [redDe(p)]));
  const publicadas = canalesPublicados(f);
  const extra = publicadas.length && clase !== "publicadas" ? ` · ya publicada en ${nombres(publicadas)}` : "";
  if (clase === "revision" && agotadaFicha(f)) return { clase, texto: `Necesita tu revisión · el juez agotó sus ${ciclo?.max ?? 4} vueltas${extra}` };
  if (clase === "revision" && cupo?.estado === "por-aprobar") return { clase, texto: `${NOMBRES_REDES_VIDEO[cupo.red]}: ${textoCupo(cupo)}${redesPend ? ` · espera tu aprobación en ${redesPend}` : ""}${extra}` };
  const preguntas = estadoPorRed(f).filter(x => x.fase === "pregunta");
  if (clase === "revision" && preguntas.length && !pendientes.some(p => !esRegistroPregunta(p))) return { clase, texto: `Necesita tu respuesta: ${preguntas.map(x => `${NOMBRES_REDES_VIDEO[x.red]} (${x.texto})`).join(", ")}${extra}` };
  if (clase === "revision") return { clase, texto: `Espera tu aprobación${redesPend ? ` en ${redesPend}` : ""}${extra}` };
  if (clase === "ajustes") return { clase, texto: `Requiere ajustes del juez${ciclo?.usadas ? ` · vuelta ${ciclo.usadas} de ${ciclo.max}` : ""}${extra}` };
  if (clase === "error") return { clase, texto: `Revisa el resultado en ${nombres(f.registros.filter(p => p.estado === "error" || p.estado === "incompleta").map(redDe)) || "la red"}${extra}` };
  if (clase === "cola" && cupo) return { clase, texto: `${NOMBRES_REDES_VIDEO[cupo.red]}: ${textoCupo(cupo)}${extra}` };
  if (clase === "publicadas") return { clase, texto: `Publicada en ${nombres(publicadas)}${f.entregas.length > publicadas.length ? ` · ${f.resumen}` : ""}` };
  if (clase === "rechazada") return { clase, texto: "Rechazada: no se publicó" };
  return { clase, texto: f.resumen };
}

// ---------------------------------------------------------------- resumen por pradera y por bot (la entrada de la pantalla)
export interface ResumenBot { botId: string; bot: string; autorizar: number; ajustes: number; error: number; hoy: number; semana: number; total: number }
export interface ResumenPradera extends Omit<ResumenBot, "botId" | "bot"> { id: string; nombre: string; bots: ResumenBot[] }
type Urgencia = Pick<ResumenBot, "autorizar" | "ajustes" | "error">;
const masUrgente = (a: Urgencia, b: Urgencia) => b.autorizar - a.autorizar || b.ajustes - a.ajustes || b.error - a.error;
/** Contadores por pradera y, dentro, por bot. Primero siempre lo que espera al autor. `praderaDe` da id y nombre de la pradera de un bot. */
export function resumenPorPradera(fichas: readonly FichaPublicacion[], praderaDe: (botId: string) => { id: string; nombre: string }, ahora = Date.now()): ResumenPradera[] {
  const praderas = new Map<string, ResumenPradera>();
  for (const f of fichas) {
    const botId = f.registros[0].botId, pr = praderaDe(botId);
    const P = praderas.get(pr.id) ?? { id: pr.id, nombre: pr.nombre, autorizar: 0, ajustes: 0, error: 0, hoy: 0, semana: 0, total: 0, bots: [] };
    let B = P.bots.find(b => b.botId === botId);
    if (!B) { B = { botId, bot: f.bot, autorizar: 0, ajustes: 0, error: 0, hoy: 0, semana: 0, total: 0 }; P.bots.push(B); }
    const e = estadoFicha(f), pub = canalesPublicados(f).length > 0, t = fechaReferencia(f), b = B;
    const suma = (k: "autorizar" | "ajustes" | "error" | "hoy" | "semana" | "total") => { P[k]++; b[k]++; };
    suma("total");
    if (e === "revision") suma("autorizar"); else if (e === "ajustes") suma("ajustes"); else if (e === "error") suma("error");
    if (pub && dentroDeFecha(t, "hoy", ahora)) suma("hoy");
    if (pub && dentroDeFecha(t, "semana", ahora)) suma("semana");
    praderas.set(pr.id, P);
  }
  const out = [...praderas.values()];
  for (const p of out) p.bots.sort((a, b) => masUrgente(a, b) || a.bot.localeCompare(b.bot));
  return out.sort((a, b) => masUrgente(a, b) || a.nombre.localeCompare(b.nombre));
}
/** Texto de un registro en el historial: el estado del cupo si es de la cola de cupos; si no, el de la bandeja. */
export const estadoRegistro = (p: PublicacionVista) => p.cupo ? textoCupo(p.cupo) : estados[p.estado];
/** Quién hizo salir un registro publicado («Salió con tu aprobación», «modo automático»…). Vacío en registros anteriores. */
export function origenTexto(p: Pick<PublicacionVista, "origen" | "estado">): string {
  if (p.estado !== "publicada") return "";
  return p.origen === "auto" ? "Salió por el modo automático (sin tu revisión)" : p.origen === "persona" ? "Salió con tu aprobación" : p.origen === "bot" ? "Salió por el modo de publicación del bot" : "";
}
/** Fallas que dejó el juez, una por frase («Escena 3 (visual): …», «General (…): …»). Sin ese formato, el motivo entero es una sola. */
export function fallasDelJuez(motivo?: string): string[] {
  const t = motivo?.trim();
  if (!t) return [];
  const partes = t.split(/\s+(?=(?:Escena \d+|General) \()/).map(x => x.trim()).filter(Boolean);
  return partes.length ? partes : [t];
}

export function enlacePublicacion(p: PublicacionVista): string | undefined {
  if (p.estado !== "publicada" || !p.resultado) return;
  let resultado;
  try { resultado = JSON.parse(p.resultado); } catch { return; }
  // Los compositores devuelven la dirección del editor en url y la del post en urlVideo.
  const valor = resultado?.urlVideo || resultado?.enlace || (!resultado?.archivo && resultado?.url);
  if (typeof valor !== "string") return;
  try { const url = new URL(valor); if (["https:","http:"].includes(url.protocol)) return url.href; } catch {}
}

// ---------------------------------------------------------------- estado corto por red (2026-12-01)
/** Una ficha corta por red: lo que pasa con la pieza en ESA red, en una o dos palabras (el detalle va en la ficha y en el tooltip). */
export interface EstadoPorRed { red: RedVideo; /** `pregunta` (0.37.13): la red espera una respuesta tuya (privacidad, reconectar, conectar); no es un fallo. */ fase: "espera" | "cupo" | "curso" | "ok" | "error" | "pregunta"; texto: string; detalle: string }
/** Texto corto de cada pregunta (lista, cabecera, casillas y canal). */
export const TEXTO_PREGUNTA: Record<import("../src/publicaciones").TipoPregunta, { corto: string; largo: string }> = {
  privacidad: { corto: "te pregunta", largo: "elige quién puede ver el video" },
  reconectar: { corto: "reconectar", largo: "hay que reconectar la cuenta" },
  conectar: { corto: "conectar", largo: "falta conectar la cuenta" },
};
export function estadoPorRed(f: Pick<FichaPublicacion, "registros">): EstadoPorRed[] {
  const orden = Object.keys(NOMBRES_REDES_VIDEO) as RedVideo[], redes = new Set<RedVideo>();
  for (const p of f.registros) { const r = redDe(p); if (r) redes.add(r); for (const d of p.destinos ?? []) redes.add(d.id); if (p.cupo) redes.add(p.cupo.red); }
  const out: EstadoPorRed[] = [];
  for (const red of orden.filter(r => redes.has(r))) {
    const propios = f.registros.filter(p => p.estado !== "sin-conexion" && (redDe(p) === red || p.cupo?.red === red || (p.estado === "pendiente" && p.destinos?.some(d => d.id === red))));
    const nombre = NOMBRES_REDES_VIDEO[red], hecho = (fase: EstadoPorRed["fase"], texto: string, detalle = texto) => out.push({ red, fase, texto, detalle: `${nombre}: ${detalle}` });
    if (propios.some(p => p.estado === "publicada")) { hecho("ok", "publicada"); continue; }
    const vivo = propios.find(p => p.cupo?.estado === "enviando" || p.estado === "publicando" || p.estado === "aprobada");
    if (vivo) { hecho("curso", "enviando"); continue; }
    // 0.37.13: lo último de la red manda: si espera una respuesta (privacidad, reconectar, conectar) es una pregunta, no un error
    const ultimoPropio = propios.filter(p => !p.cupo).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).at(-1);
    const preg = ultimoPropio && esRegistroPregunta(ultimoPropio) ? preguntaDeMotivo(ultimoPropio.motivo, ultimoPropio.reconectar) : undefined;
    if (preg) { hecho("pregunta", TEXTO_PREGUNTA[preg].corto, TEXTO_PREGUNTA[preg].largo); continue; }
    const falla = propios.find(p => p.cupo?.estado === "fallida" || p.estado === "error" && !esRegistroPregunta(p) || p.estado === "incompleta" && !p.retomable);
    if (falla) { hecho("error", "revisar", falla.cupo?.motivo ?? falla.motivo ?? "revisa el resultado"); continue; }
    const pend = propios.find(p => !p.cupo && p.estado === "pendiente");
    if (pend?.motivo && !esMotivoSinPunto(pend.motivo) && !esRegistroPregunta(pend)) { hecho("error", "no salió", pend.motivo); continue; }
    const cupo = propios.find(p => p.cupo?.estado === "por-aprobar" || p.cupo?.estado === "aprobada")?.cupo;
    if (cupo) { hecho("cupo", cupo.estado === "aprobada" ? `en cola ${rotuloCupo(cupo)}` : `espera · ${rotuloCupo(cupo)}`, textoCupo(cupo)); continue; }
    if (pend || propios.some(p => p.estado === "incompleta")) hecho("espera", "espera tu aprobación", "espera tu aprobación");
  }
  return out;
}
/** La misma etiqueta de la lista y de la cabecera, sin nombres de redes (van como fichas por red): corta, con lo que hay que hacer. */
export function estadoCorto(f: FichaPublicacion): string {
  const { clase, texto } = estadoTarjeta(f);
  const ciclo = [...f.registros].reverse().find(p => p.ciclo)?.ciclo;
  const cupo = f.registros.find(p => p.cupo?.estado === "por-aprobar")?.cupo;
  const hechas = estadoPorRed(f).filter(x => x.fase === "ok").length;
  if (clase === "revision" && agotadaFicha(f)) return "Necesita tu revisión";
  if (clase === "revision") return `Espera tu aprobación${cupo ? ` · ${rotuloCupo(cupo)}` : ""}`;
  if (clase === "ajustes") return `Requiere ajustes del juez${ciclo?.usadas ? ` · vuelta ${ciclo.usadas} de ${ciclo.max}` : ""}`;
  if (clase === "error") return "Revisa el resultado";
  if (clase === "cola") return "En cola: sale en su cupo";
  if (clase === "publicadas") return hechas > 1 ? `Publicada en ${hechas} redes` : "Publicada";
  return texto;
}
