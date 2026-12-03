/**
 * Modo Objetivo: reglas PURAS de «por dónde sigue» (sin Node: también las usa el webview).
 *  - caminos: qué ya se probó y falló, para no repetirlo y para saber cuándo no queda camino;
 *  - políticas por objetivo: qué decide solo, con qué modelo sigue si uno se cae o se queda pillado, qué pasa al cumplirlo;
 *  - navegador: qué perfiles y dominios usa un flujo, y si la persona los permitió;
 *  - avance visible y paso de un objetivo cumplido a plantilla reutilizable.
 */
import type { AlCumplir, Bot, FlowTemplate, Goal, GoalCamino, GoalNecesidad, GoalDecision, GoalModeloRef, GoalModoFlujo, GoalPlantillaModo, GoalPersona, GoalPoliticas, RegistroCumplido } from "../types";
import { flowsOf } from "../types";
import { dominiosDe, selectores } from "../runner/navegadorReglas";
import { hostCalza } from "../variablesGlobales";

export const MAX_CAMINOS_DEF = 5, MAX_CAMINOS_TOPE = 20, MISMO_ERROR_ATASCO = 2, MAX_REBOTES = 3, MAX_PERSONA = 3, EXTRA_POR_ESCALADA = 2, FALLAS_PARA_ESCALAR = 3;
const MAX_LISTA_CAMINOS = 30, MAX_DECISIONES = 30, MAX_CAMBIOS = 20;
export const PREFIJO_BORRADOR = "objetivo-";
/** Plantilla de trabajo de un objetivo: no es una plantilla reutilizable hasta que la persona (o «al cumplir») la convierte en una. */
export const esBorradorObjetivo = (id: unknown) => String(id ?? "").startsWith(PREFIJO_BORRADOR);

/** El «para qué» de un pedido de cuenta/conexión sin espacios de más ni puntuación final: así el texto no sale con «..» ni «.)». */
export const limpiarPara = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim().replace(/[\s.;,:]+$/, "");
/** El motivo de una espera de cuenta/conexión, escrito UNA vez. */
export function textoCuenta(n: Pick<GoalNecesidad, "tipo" | "servicio" | "para">, quien = "La IA necesita"): string {
  const para = limpiarPara(n.para);
  return `${quien} ${n.tipo === "conexion" ? "una conexión" : "una cuenta"} de ${n.servicio ?? "un servicio"}${para ? " (" + para + ")" : ""}.`;
}

const txt = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const refs = (v: unknown): GoalModeloRef[] => {
  const seen = new Set<string>(), out: GoalModeloRef[] = [];
  for (const raw of Array.isArray(v) ? v : []) {
    const x = raw as GoalModeloRef, ref = { connection: txt(x?.connection, 60), model: txt(x?.model, 80) || undefined };
    const k = `${ref.connection}\0${ref.model ?? ""}`;
    if (ref.connection && !seen.has(k)) { seen.add(k); out.push(ref); }
    if (out.length === 5) break;
  }
  return out;
};
const mismoModelo = (a?: GoalModeloRef, b?: GoalModeloRef) => !!a && !!b && a.connection === b.connection && (a.model ?? "") === (b.model ?? "");

/** Horas hasta el recordatorio único (0 = sin recordatorio; tope una semana). */
export const normRecordarHoras = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(168, Math.round(n * 100) / 100) : 0; };
/** «Cuando lo logre»: tolera datos viejos y basura (sin valor válido = undefined, que el host trata como «plantilla» como antes). */
export const normAlCumplir = (v: unknown): AlCumplir | undefined => (v === "plantilla" || v === "unica" || v === "desaparecer" || v === "preguntar" ? v : undefined);
/** Políticas saneadas. Sin configurar no cambia nada de lo de antes, salvo el tope de caminos. */
export function normPoliticas(raw: unknown): GoalPoliticas {
  const r = (raw && typeof raw === "object" ? raw : {}) as GoalPoliticas, n = Math.floor(Number(r.maxCaminos));
  const escalar = refs(r.escalar), e = Math.floor(Number(r.maxEscaladas));
  return { ...(typeof r.escalarAutomatico === "boolean" ? { escalarAutomatico: r.escalarAutomatico } : {}), decideMenores: r.decideMenores === true, maxCaminos: Number.isFinite(n) && n >= 1 ? Math.min(MAX_CAMINOS_TOPE, n) : MAX_CAMINOS_DEF, respaldos: refs(r.respaldos), escalar,
    maxEscaladas: Number.isFinite(e) && e >= 0 ? Math.min(escalar.length, e) : escalar.length, alCumplir: normAlCumplir(r.alCumplir), nombrePlantilla: txt(r.nombrePlantilla, 60) || undefined,
    ...(txt(r.avisarA, 120) ? { avisarA: txt(r.avisarA, 120) } : {}), ...(normRecordarHoras(r.recordarHoras) ? { recordarHoras: normRecordarHoras(r.recordarHoras) } : {}) };
}

// ---------------------------------------------------------------- caminos
export const caminosActivos = (g: Pick<Goal, "caminos">) => (g.caminos ?? []).filter(c => !c.superado);
export const caminoDeFlujo = (g: Pick<Goal, "caminos">, huella: string) => caminosActivos(g).find(c => c.hashes?.includes(huella));
/** Anota un intento fallido: mismo error (o mismo flujo) = el mismo camino, una vez más. */
export function registrarCamino(g: Goal, i: { clave: string; flowHash?: string; plan: string; porque: string; n: number }): GoalCamino {
  const l = g.caminos ?? [], c = l.find(x => !x.superado && (x.clave === i.clave || (!!i.flowHash && x.hashes?.includes(i.flowHash))));
  if (c) { c.veces++; c.n = i.n; if (i.flowHash && !c.hashes?.includes(i.flowHash)) c.hashes = [...(c.hashes ?? []), i.flowHash].slice(-12); g.caminos = l; return c; }
  const nuevo: GoalCamino = { clave: i.clave.slice(0, 180), hashes: i.flowHash ? [i.flowHash] : [], plan: txt(i.plan, 220), porque: txt(i.porque, 260), veces: 1, n: i.n };
  g.caminos = [...l, nuevo].slice(-MAX_LISTA_CAMINOS); return nuevo;
}
/** Una ejecución salió bien: lo anterior ya no cuenta como callejón. */
export function superarCaminos(g: Goal) { if (g.caminos?.length) g.caminos = g.caminos.map(c => ({ ...c, superado: true })); }
export function estadoCaminos(g: Goal): { distintos: number; peor: number; limite: number; atascado: boolean; agotado: boolean } {
  const a = caminosActivos(g), limite = normPoliticas(g.politicas).maxCaminos! + (g.extraCaminos ?? 0), peor = a.reduce((m, c) => Math.max(m, c.veces), 0);
  return { distintos: a.length, peor, limite, atascado: peor >= MISMO_ERROR_ATASCO, agotado: a.length >= limite || peor >= limite };
}
/** Lo que se le dice a la persona cuando no queda camino: qué probó y qué falta. */
export function resumenCaminos(g: Goal): string {
  const a = caminosActivos(g), l = a.slice(-6).map(c => `${c.plan} (${c.veces} ${c.veces === 1 ? "vez" : "veces"}): ${c.porque}`);
  return `No me queda un camino que probar. Intenté ${a.length} ${a.length === 1 ? "camino" : "caminos"}: ${l.join(" · ")}. Falta: ${g.falta || "algo que no puedo conseguir solo; revisa el último error y dime por dónde sigo con «Cambiar de enfoque»"}.`.slice(0, 1500);
}
export function seccionCaminos(g: Goal): string {
  const a = caminosActivos(g); if (!a.length) return "";
  const e = estadoCaminos(g);
  return `# CAMINOS QUE NO SIRVIERON (no los repitas; llevas ${e.distintos} de un máximo de ${e.limite})\n${a.map(c => `- ${c.plan} · ${c.veces} ${c.veces === 1 ? "intento" : "intentos"} · ${c.porque}`).join("\n")}\nUn flujo idéntico a uno de estos NO se ejecuta. Cambia de ESTRATEGIA, no de detalle: otra fuente o API oficial, un conector o MCP, crear la pieza que falta con una tarjeta de código, partir la meta. Si de verdad no queda camino, responde "imposible" y di en "falta" qué necesitas.`;
}

// ---------------------------------------------------------------- libertad de decisión
const NO_ES_MENOR = /contrase|clave|password|token|credencial|tarjeta|pago|pagar|cobr|precio|plan de|suscri|factur|t[eé]rminos|condiciones|acept|legal|contrato|borrar|eliminar|irreversible|publicar|enviar a/i;
/** ¿Esta pregunta la puede resolver el bot? Solo si la persona lo permitió, la IA la declaró «menor» y no toca nada delicado. Ante la duda, pregunta a la persona. */
export function puedeDecidirSolo(g: Goal, v: { categoria?: string; pregunta?: string; motivo?: string }): boolean {
  return normPoliticas(g.politicas).decideMenores === true && v.categoria === "menor" && (g.rebotes ?? 0) < MAX_REBOTES && !NO_ES_MENOR.test(`${v.pregunta ?? ""} ${v.motivo ?? ""}`);
}
export function registrarDecisiones(g: Goal, l: GoalDecision[] | undefined, n: number) {
  if (!l?.length || !normPoliticas(g.politicas).decideMenores) return;
  const nuevas = l.map(d => ({ que: txt(d.que, 100), valor: txt(d.valor, 160), porque: txt(d.porque, 200) || undefined, n })).filter(d => d.que && d.valor);
  g.decisiones = [...(g.decisiones ?? []).filter(d => !nuevas.some(x => x.que === d.que)), ...nuevas].slice(-MAX_DECISIONES);
}
export function seccionPoliticas(g: Goal): string {
  const p = normPoliticas(g.politicas), L: string[] = [];
  L.push(p.decideMenores
    ? `# LIBERTAD DE DECISIÓN\nDecide TÚ los datos menores con el contexto (un nombre, una descripción, una categoría, un formato) y anótalos en "decisiones": [{"que":"…","valor":"…","porque":"…"}]. NO preguntes por ellos.\nSiempre le preguntas a la persona (con "categoria": "plata", "credencial", "terminos" o "irreversible"): dinero o planes pagados, claves y datos de acceso, aceptar términos o condiciones, y lo que no se pueda deshacer. No aceptes términos ni pagues nunca por tu cuenta.`
    : `# LIBERTAD DE DECISIÓN\nSi te falta un dato, pregúntalo. Marca la pregunta con "categoria": "menor", "plata", "credencial", "terminos" o "irreversible".`);
  if (p.decideMenores) L.push("Cuando la meta ya nombra la fuente, elige su página pública o un feed disponible y registra la URL como evidencia. Antes de pedir una API en un formulario intenta una lectura pública. Si aparece una verificación humana, usa la espera de navegador; si una fuente alternativa no mide lo mismo, dilo y conserva lo avanzado.");
  if (g.decisiones?.length) L.push("Ya decidiste (mantenlo):\n" + g.decisiones.map(d => `- ${d.que}: ${d.valor}`).join("\n"));
  return L.join("\n");
}

// ---------------------------------------------------------------- modelo
export const rutaIA = (g: Goal): GoalModeloRef | undefined => (g.modeloActivo ? { connection: g.modeloActivo.connection, model: g.modeloActivo.model } : undefined);
/** El siguiente modelo de respaldo que no es el que acaba de caerse. */
export function siguienteRespaldo(g: Goal): { ref: GoalModeloRef; idx: number } | undefined {
  const l = normPoliticas(g.politicas).respaldos!;
  for (let i = g.respaldoIdx ?? 0; i < l.length; i++) if (!mismoModelo(l[i], g.modeloActivo)) return { ref: l[i], idx: i + 1 };
  return undefined;
}
/** Siguiente referencia configurada en el objetivo, preservando el orden guardado y el tope. La lista puede ser una escalera de modelos de una conexión. */
export function siguienteEscalada(g: Goal): GoalModeloRef | undefined {
  const p = normPoliticas(g.politicas), n = g.escaladas ?? 0;
  if (p.escalarAutomatico === false || !g.motorOrigen || n >= p.maxEscaladas!) return undefined;
  const ref = p.escalar![n];
  const base = nivelModeloGoal(g.modeloOrigen), target = nivelModeloGoal(ref?.model);
  return ref?.connection === g.motorOrigen && base && target && NIVEL_ORDEN.indexOf(target) > NIVEL_ORDEN.indexOf(base) ? ref : undefined;
}
export type NivelGoal = "luna" | "terra" | "sol" | "astra";
const NIVEL_ORDEN: NivelGoal[] = ["luna", "terra", "sol", "astra"];
/** Niveles publicados explícitamente por el catálogo GPT-6; los modelos desconocidos quedan fuera para no degradar ni comprar otro tier. */
export function nivelModeloGoal(modelo: string | undefined): NivelGoal | undefined {
  const m = /^gpt-\d+(?:\.\d+)*-(luna|terra|sol|astra)$/.exec(String(modelo ?? "").toLowerCase());
  return m?.[1] as NivelGoal | undefined;
}
/** Escalera ascendente del catálogo publicado para UNA conexión. Solo usa modelos con nivel mayor al modelo inicial. */
export function escaleraAutomaticaGoal(engine: string, baseModel: string | undefined, catalogo: readonly { id: string; label?: string; origin?: string; probado?: string; fallo?: string }[]): GoalModeloRef[] {
  const base = nivelModeloGoal(baseModel); if (!engine || !base) return [];
  const inicio = NIVEL_ORDEN.indexOf(base), usados = new Set<string>(), out: GoalModeloRef[] = [];
  for (const nivel of NIVEL_ORDEN.slice(inicio + 1)) {
    const model = catalogo.filter(m => (m.origin !== "manual" || (!!m.probado && !m.fallo)) && nivelModeloGoal(m.id) === nivel && !usados.has(m.id)).sort((a, b) => {
      const v = (id: string) => { const m = /^gpt-(\d+)(?:\.(\d+))?/.exec(id); return m ? Number(m[1]) * 100 + Number(m[2] ?? 0) : -1; };
      return v(b.id) - v(a.id);
    })[0];
    if (model) { usados.add(model.id); out.push({ connection: engine, model: model.id }); }
  }
  return out;
}
export function cambiarModelo(g: Goal, ref: GoalModeloRef, por: "caida" | "atasco", n: number, motivo: string) {
  const nombre = (r?: GoalModeloRef) => (r ? `${r.connection}${r.model ? " · " + r.model : ""}` : "el del bot");
  g.cambiosModelo = [...(g.cambiosModelo ?? []), { n, de: nombre(g.modeloActivo), a: nombre(ref), por, motivo: txt(motivo, 200) }].slice(-MAX_CAMBIOS);
  g.modeloActivo = { ...ref, por };
}

// ---------------------------------------------------------------- navegador: perfiles y dominios del flujo
export interface NavDeFlujo { tarjeta: string; perfil: string; dominios: string[]; url?: string }
export function navegadoresDe(flow: FlowTemplate): NavDeFlujo[] {
  const out: NavDeFlujo[] = [];
  for (const fl of flowsOf(flow)) for (const st of fl.steps ?? []) {
    if (st.kind !== "browser") continue;
    const c = st as unknown as { perfil?: unknown; dominios?: unknown; pasos?: unknown }, pasos = Array.isArray(c.pasos) ? c.pasos as Array<{ op?: string; url?: unknown }> : [];
    out.push({ tarjeta: st.title || st.id, perfil: String(c.perfil ?? "").trim(), dominios: dominiosDe(c), url: pasos.find(p => p.op === "abrir" || p.op === "iniciar_sesion")?.url as string | undefined });
  }
  return out;
}
export type RevisionNav = { tipo: "ok" } | { tipo: "rechazo"; motivo: string } | { tipo: "permiso"; persona: GoalPersona };
/**
 * Antes de ejecutar: la IA no puede ampliar sola los dominios que ya pararon el objetivo, ni usar sin permiso un perfil que puede tener una sesión guardada.
 * `perfilExiste` ausente = sin control de perfiles (motor de pruebas).
 */
export function revisarNavegadores(g: Goal, flow: FlowTemplate, perfilExiste?: (perfil: string) => boolean): RevisionNav {
  for (const n of navegadoresDe(flow)) {
    if (n.perfil.includes("{{")) return { tipo: "rechazo", motivo: `la tarjeta «${n.tarjeta}» debe usar un perfil con nombre fijo, no una variable: el permiso se da por perfil` };
    const vetado = (g.dominiosVetados ?? []).find(v => !(g.dominiosAprobados ?? []).some(a => hostCalza(v, a)) && n.dominios.some(d => hostCalza(v, d)));
    if (vetado) return { tipo: "rechazo", motivo: `«${vetado}» no está permitido: lo decide la persona, no se agrega a «dominios» por tu cuenta. Usa la sesión del perfil o busca otro camino` };
    if (!perfilExiste || !n.perfil || (g.sesiones ?? []).some(s => s.perfil === n.perfil)) continue;
    if (perfilExiste(n.perfil)) return { tipo: "permiso", persona: { tipo: "permiso_perfil", perfil: n.perfil, dominios: n.dominios, tarjeta: n.tarjeta, origen: typeof n.url === "string" && !n.url.includes("{{") ? n.url : undefined } };
    g.sesiones = [...(g.sesiones ?? []), { perfil: n.perfil, at: new Date().toISOString(), origen: "nuevo" }];     // perfil vacío, creado para este objetivo
  }
  return { tipo: "ok" };
}
const DELICADO = /acept|agree|accept|t[eé]rminos|terms|condiciones|pagar|pay\b|comprar|buy|checkout|suscrib|subscribe|eliminar|borrar|delete|remove|publicar|publish|create app|crear (la )?app/i;
/** Pasos del navegador que conviene mirar con calma en la aprobación de la vuelta (aceptar, pagar, borrar, publicar, crear). Solo agrega avisos: nunca quita una aprobación. */
export function accionesDelicadas(flow: FlowTemplate): string[] {
  const out: string[] = [];
  for (const fl of flowsOf(flow)) for (const st of fl.steps ?? []) {
    if (st.kind !== "browser") continue;
    const pasos = (st as unknown as { pasos?: unknown }).pasos;
    for (const p of Array.isArray(pasos) ? pasos as Array<Record<string, unknown>> : []) if (["clic", "tecla", "elegir", "escribir"].includes(String(p.op))) { const q = [...selectores(p), p.valor ?? ""].join(" "); if (DELICADO.test(q)) out.push(`${st.title || st.id}: ${String(p.op)} ${txt(q, 80)}`); }
  }
  return out.slice(0, 8);
}

// ---------------------------------------------------------------- avance visible
export const TXT_EN_PROCESO = "En proceso de cumplir objetivo";
export function avanceObjetivo(g: Goal): { texto: string; hechos: number; total: number; ahora?: string } {
  const n = (g.descartadas ?? 0) + g.vueltas.length, hs = g.hitos ?? [];
  if (hs.length) { const h = hs.filter(x => x.hecho).length; return { texto: `hito ${Math.min(h + 1, hs.length)} de ${hs.length}`, hechos: h, total: hs.length, ahora: g.actual }; }
  const cur = g.vueltas.at(-1)?.veredicto === "pendiente" ? n : n + 1;
  return { texto: g.maxVueltas > 0 ? `vuelta ${cur} de ${g.maxVueltas}` : `vuelta ${cur}`, hechos: Math.max(0, cur - 1), total: g.maxVueltas, ahora: g.actual };
}

// ---------------------------------------------------------------- de objetivo a plantilla
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
/** Copia reutilizable del flujo que cumplió el objetivo: id propio, versión 1, nombre elegido. El borrador no se toca. */
export function plantillaDesdeObjetivo(flow: FlowTemplate, nombre: string, idsOcupados: readonly string[], meta: string): FlowTemplate {
  const name = txt(nombre, 60) || txt(meta, 60) || flow.name, base = `plantilla-${slug(name) || "objetivo"}`;
  let id = base; for (let i = 2; idsOcupados.includes(id); i++) id = `${base}-${i}`;
  return { ...structuredClone(flow), id, name, version: 1 };
}

// ---------------------------------------------------------------- ciclo de vida: histórico, desaparecer y modos del flujo
export const MAX_HISTORICO = 20, MAX_CUMPLIDOS = 50;
/** Los tres modos del flujo en la interfaz → el modo interno del objetivo (reemplaza = «nueva», modifica = «mejorar»). Acepta también los nombres internos. */
export function modoFlujoAPlantilla(v: unknown): GoalPlantillaModo | undefined {
  return v === "reemplaza" || v === "nueva" ? "nueva" : v === "modifica" || v === "mejorar" ? "mejorar" : v === "agrega" ? "agrega" : undefined;
}
export const plantillaAModoFlujo = (m: GoalPlantillaModo | undefined): GoalModoFlujo | undefined => (m === "nueva" ? "reemplaza" : m === "mejorar" ? "modifica" : m === "agrega" ? "agrega" : undefined);
/** Ids de todos los pasos del flujo (todas sus hojas). */
export const idsDePasos = (flow: FlowTemplate): string[] => flowsOf(flow).flatMap(f => (f.steps ?? []).map(s => String(s.id)));
/** Pasos del flujo base que ya no están en el flujo propuesto («agrega» exige conservarlos todos). */
export const pasosFaltantes = (base: readonly string[] | undefined, flow: FlowTemplate): string[] => { const hay = new Set(idsDePasos(flow)); return (base ?? []).filter(id => !hay.has(id)); };

/** Resumen corto del resultado de un objetivo cumplido (lo que dijo la IA al declararlo: evidencia, si no motivo). */
export function resumenDeCumplido(g: Goal): string {
  const v = [...(g.vueltas ?? [])].reverse().find(x => x.veredicto === "cumplido");
  return txt(g.resumen || v?.evidencia || v?.motivo || g.motivo || "Objetivo cumplido.", 240);
}
/** Un objetivo cumplido entra al histórico DE INMEDIATO (tope 20, lo más viejo sale). Idempotente: si ya está (mismo inicio y meta) se reemplaza, no se duplica. */
export function archivarEnHistorico(historial: readonly Goal[] | undefined, g: Goal, ahora: string = new Date().toISOString()): Goal[] {
  const arch: Goal = { ...g, ...(g.estado === "cumplido" ? { resumen: resumenDeCumplido(g) } : g.motivo && !g.resumen ? { resumen: txt(g.motivo, 240) } : {}), endedAt: g.endedAt ?? ahora };
  const mismo = (x: Goal) => x.text === g.text && (x.startedAt ?? "") === (g.startedAt ?? "") && x.estado === g.estado;
  const l = (historial ?? []).filter(x => !mismo(x));
  return [...l, arch].slice(-MAX_HISTORICO);
}
/** Migración idempotente: un bot que hoy tiene un `goal` cumplido lo pasa al histórico y queda libre. undefined = nada que hacer. */
export function migrarCumplido(b: Pick<Bot, "goal" | "goalHistory">, aviso: (mensaje: string) => void = () => undefined): { goal: undefined; goalHistory: Goal[] } | undefined {
  if (!b || typeof b !== "object") { aviso("Migración de objetivos: un bot llegó corrupto y se salta."); return undefined; }
  if (!b.goal || typeof b.goal !== "object" || b.goal.estado !== "cumplido") return undefined;
  // Un histórico que no es lista (dato dañado) se toma como vacío: no aborta la migración de los demás bots.
  if (b.goalHistory !== undefined && !Array.isArray(b.goalHistory)) aviso("Migración de objetivos: el histórico de un bot no era una lista; se parte de uno vacío.");
  const lista: Goal[] = Array.isArray(b.goalHistory) ? b.goalHistory : [];
  return { goal: undefined, goalHistory: archivarEnHistorico(lista, b.goal) };
}
/** «Desaparecer» pide un segundo clic en el mismo botón: el primero solo lo arma y avisa a quién se borra; el segundo envía. */
export function pasoDesaparecer(armado: boolean, nombre: string): { enviar: boolean; armado: boolean; texto: string } {
  return armado ? { enviar: true, armado: false, texto: "Desaparecer" } : { enviar: false, armado: true, texto: `Vuelve a pulsar para borrar a ${nombre}` };
}
/** Publicaciones del bot que aún se resuelven en la bandeja: con alguna, el bot no puede desaparecer (quedarían huérfanas). */
export const ESTADOS_PUBLICACION_POR_RESOLVER: readonly string[] = ["pendiente", "aprobada", "publicando", "incompleta", "error"];
export function bloqueoPorPublicaciones(nombre: string, publicaciones: readonly { botId: string; estado: string }[] | undefined, botId: string): string | undefined {
  const n = (publicaciones ?? []).filter(p => p.botId === botId && ESTADOS_PUBLICACION_POR_RESOLVER.includes(p.estado)).length;
  return n ? `${nombre} todavía tiene ${n} ${n === 1 ? "publicación por resolver" : "publicaciones por resolver"}: si desaparece ahora quedarían huérfanas. Resuélvelas en Publicaciones (apruébalas, recházalas o confirma si salieron) y elige «Desaparecer» de nuevo.` : undefined;
}
/** Registro de un bot efímero que cumplió su objetivo y se va (se guarda ANTES de borrarlo). */
export function registroDeCumplido(b: Pick<Bot, "id" | "name">, g: Goal, plantilla?: { id: string; version: number; nombre?: string }, ahora: string = new Date().toISOString()): RegistroCumplido {
  const p = plantilla ?? (g.plantillaCreada ? { ...g.plantillaCreada } : undefined);
  return { botId: b.id, nombre: txt(b.name, 24), meta: txt(g.text, 300), resultado: resumenDeCumplido(g), ...(g.usd !== undefined ? { usd: g.usd } : {}), llamadas: g.llamadas ?? 0, vueltas: (g.descartadas ?? 0) + (g.vueltas?.length ?? 0), fecha: g.endedAt ?? ahora, ...(p ? { plantilla: p } : {}) };
}
/** Agrega un registro (los más recientes primero, tope 50); el mismo bot no se repite. */
export const agregarCumplido = (l: readonly RegistroCumplido[] | undefined, r: RegistroCumplido): RegistroCumplido[] => [r, ...(l ?? []).filter(x => x.botId !== r.botId)].slice(0, MAX_CUMPLIDOS);
