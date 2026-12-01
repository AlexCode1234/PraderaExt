/**
 * Rutas del modo Objetivo: el caso real «crear la app de LinkedIn» simulado de punta a punta, sin internet, sin cuentas y sin credenciales de nadie.
 * Un servidor local hace de LinkedIn (127.0.0.1) y otro nombre local (localhost) hace de tercero: telemetría, marco de «entrar con Google» y SSO.
 * Se importa por espacio de nombres a propósito: así estas pruebas compilan y FALLAN una por una contra la versión anterior.
 */
import * as http from "node:http";
import * as fs from "node:fs/promises";
import * as fsSync from "node:fs";
import * as path from "node:path";
import * as Nav from "../src/runner/navegador";
import * as Reglas from "../src/runner/navegadorReglas";
import * as Obj from "../src/agent/objetivo";
import * as Host from "../src/agent/objetivoHost";
import { findBrowser, closeBrowser } from "../src/runner/video";
import { lanzarConPerfil } from "../src/runner/social";
import { hooks, shown } from "./vscode-stub";
import type { Bot, FlowTemplate, Goal, GoalPersona, RunRecord } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
type Any = any;   // eslint-disable-line @typescript-eslint/no-explicit-any
const R = Reglas as Any, O = Obj as Any, N = Nav as Any;
const cargarRutas = async (): Promise<Any> => { try { return await import("../src/agent/objetivoRutas"); } catch { return {}; } };
const rejects = (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));
const obj = (o: unknown) => "```objetivo\n" + JSON.stringify(o) + "\n```";
const F = (steps: unknown[], name: string) => ({ schema: "pradera.flow/1", id: "x", name, version: 9, steps: [{ id: "t", kind: "trigger", title: "A mano", trigger: "manual" }, ...steps] });
const seguir = (flow: unknown, extra: Record<string, unknown> = {}) => `${obj({ estado: "seguir", motivo: "pruebo", enfoque: "pruebo", ...extra })}\n\`\`\`flow\n${JSON.stringify(flow)}\n\`\`\``;
const LOG = (t: string) => F([{ id: "s", kind: "logic", title: t, op: "set", value: t, saveAs: "d" }], t);

/** Un mundo mínimo del bucle: IA guionada, ejecución inyectada, reloj que no espera. */
function mundo(o: { guion: Array<string | ((p: string, ruta?: Any) => string)>; ejecutar: (flow: FlowTemplate, i: number) => Partial<RunRecord> | Promise<Partial<RunRecord>>; meta?: Record<string, unknown>; persona?: () => GoalPersona | undefined; perfilExiste?: (p: string) => boolean; botId?: string }) {
  const tpls = new Map<string, FlowTemplate>(), prompts: string[] = [], rutas: Any[] = [], aprobaciones: Any[] = []; let i = 0, ej = 0, ultimo: Goal | undefined;
  const deps: Any = {
    contrato: async () => "contrato", guardarPlantilla: async (f: FlowTemplate) => { tpls.set(f.id, f); }, codigoSinAprobar: () => [], pedirAprobacion: async (r: Any) => { aprobaciones.push(r); return true; },
    preguntar: async (_s: string, p: string, _a: AbortSignal, ruta?: Any) => { prompts.push(p); rutas.push(ruta); if (prompts.length > 40) return obj({ estado: "imposible", motivo: "corte de la prueba: seguía en bucle" }); const x = o.guion[Math.min(i++, o.guion.length - 1)]; if (x === "CAE") throw new Error("503 modelo caído"); return typeof x === "function" ? x(p, ruta) : x; },
    ejecutar: async () => ({ ok: true, steps: [], ms: 1, ...(await o.ejecutar([...tpls.values()].at(-1)!, ej++)) }), cancelarEjecucion() {}, guardar: (g: Goal) => { ultimo = g; }, secretos: () => [],
    plantillaActual: (id: string) => tpls.get(id), siguienteVersion: () => 1, dormir: async () => undefined, necesitaPersona: o.persona, perfilExiste: o.perfilExiste,
  };
  const correr = (g: Goal, extra: Record<string, unknown> = {}) => Obj.cumplirObjetivo({ botId: o.botId ?? "r1", goal: g, ...extra } as never, deps);
  return { deps, correr, prompts, rutas, aprobaciones, get ejecuciones() { return ej; }, get ultimo() { return ultimo; }, meta: () => Obj.metaNueva({ text: "Crear la app de LinkedIn para conectar Pradera", maxVueltas: 12, ...(o.meta ?? {}) } as never) };
}
const falla = (error: string) => ({ ok: false, error, steps: [{ id: "s", title: "Paso", kind: "http", status: "error", ms: 1, error }] }) as unknown as Partial<RunRecord>;

export async function objetivoRutasTests(ok: Ok, eq: Eq, tmp: string, _root: string) {
  const Z = await cargarRutas();
  console.log("objetivo · rutas: dominios, caminos, libertad, modelo y plantillas");

  eq("niveles automáticos: solo los identificadores publicados y solo los candidatos superiores del mismo engine", [Z.nivelModeloGoal("gpt-2-luna"), Z.nivelModeloGoal("gpt-1.6-terra"), Z.nivelModeloGoal("gpt-2-sol"), Z.nivelModeloGoal("gpt-2-astra"), Z.nivelModeloGoal("gpt-5.5"), Z.escaleraAutomaticaGoal("codex", "gpt-2-luna", [{ id: "gpt-2-astra", origin: "programa" }, { id: "gpt-2-sol", origin: "programa" }, { id: "gpt-2-luna", origin: "programa" }, { id: "gpt-1.6-sol", origin: "programa" }, { id: "gpt-1.6-terra", origin: "programa" }, { id: "gpt-5.5", origin: "servicio" }, { id: "gpt-6.2-astra", origin: "manual" }])], ["luna", "terra", "sol", "astra", undefined, [{ connection: "codex", model: "gpt-1.6-terra" }, { connection: "codex", model: "gpt-2-sol" }, { connection: "codex", model: "gpt-2-astra" }]]);
  eq("las rutas guardadas ajenas o del mismo nivel no autorizan escalar; solo sube dentro del engine y el modelo de origen", [Z.siguienteEscalada({ motorOrigen: "codex", modeloOrigen: "gpt-2-luna", escaladas: 0, politicas: { escalar: [{ connection: "claude", model: "gpt-2-sol" }], maxEscaladas: 1 } } as Goal), Z.siguienteEscalada({ motorOrigen: "codex", modeloOrigen: "gpt-2-luna", escaladas: 0, politicas: { escalar: [{ connection: "codex", model: "gpt-2-sol" }], maxEscaladas: 1 } } as Goal), Z.siguienteEscalada({ motorOrigen: "codex", modeloOrigen: "gpt-2-sol", escaladas: 0, politicas: { escalar: [{ connection: "codex", model: "gpt-2-luna" }], maxEscaladas: 1 } } as Goal)], [undefined, { connection: "codex", model: "gpt-2-sol" }, undefined]);

  // ---------------------------------------------------------------- 2. dominios: los bloqueos reales del caso LinkedIn
  const dec = (url: string, metodo: string, navegacion: boolean, principal: boolean) => R.decidirRed?.({ url, metodo, navegacion, principal }, ["linkedin.com"]);
  const clase = (d: Any) => d?.accion === "seguir" ? "seguir" : d?.clase;
  eq("red: telemetría POST a qualtrics y demdex = tercero (no tumba el paso)", [clase(dec("https://zn.siteintercept.qualtrics.com/x", "POST", false, false)), clase(dec("https://lnkd.demdex.net/id", "POST", false, false))], ["tercero", "tercero"]);
  eq("red: marcos incrustados de accounts.google.com y demdex = tercero", [clase(dec("https://accounts.google.com/gsi/iframe", "GET", true, false)), clase(dec("https://lnkd.demdex.net/dest5.html", "GET", true, false))], ["tercero", "tercero"]);
  eq("red: la pestaña yéndose a accounts.google.com = principal (decide la persona)", clase(dec("https://accounts.google.com/o/oauth2/auth", "GET", true, true)), "principal");
  eq("red: formulario de la pestaña hacia otro dominio = formulario", clase(dec("https://malo.example/robar", "POST", true, true)), "formulario");
  eq("red: lo de linkedin.com y sus subdominios sigue", [clase(dec("https://www.linkedin.com/login", "GET", true, true)), clase(dec("https://developer.linkedin.com/x", "POST", false, false))], ["seguir", "seguir"]);
  eq("red: una imagen de un CDN ajeno se sigue cargando", clase(dec("https://static.licdn.com/a.png", "GET", false, false)), "seguir");
  eq("la URL que se guarda no lleva parámetros (ahí viajan tokens)", R.urlSinDatos?.("https://www.linkedin.com/login?session_redirect=abc&token=zzz#f"), "https://www.linkedin.com/login");

  // ---------------------------------------------------------------- 3. bucle: no repetir, cambiar, detenerse
  {
    const A = LOG("Camino A"), B = LOG("Camino B"), C = LOG("Camino C");
    const m = mundo({ guion: [seguir(A), seguir(B), seguir(A), seguir(C), obj({ estado: "cumplido", evidencia: "ok" })], ejecutar: (f) => (f.name === "Camino C" ? {} : falla(`falló ${f.name}`)) });
    const g = await m.correr(m.meta());
    eq("bucle: A, B, A: la segunda A NO se ejecuta (ya falló), sigue por C y cumple", [g.estado, m.ejecuciones, g.vueltas.filter(v => v.veredicto === "repetido").length], ["cumplido", 3, 1]);
    ok("bucle: la IA recibe la lista de caminos que no sirvieron", /CAMINOS QUE NO SIRVIERON[\s\S]*Camino A/.test(m.prompts[2] ?? ""), m.prompts[2]?.slice(-500));
  }
  {
    let n = 0; const m = mundo({ guion: [() => seguir(LOG(`Variante ${++n}`)), ...Array(30).fill(0).map(() => () => seguir(LOG(`Variante ${++n}`)))], ejecutar: () => falla("HTTP 403: el sitio no deja"), meta: { maxVueltas: 0, politicas: { maxCaminos: 3 } } });
    const g = await m.correr(m.meta());
    // 2026-11-20: sin caminos el bot no se rinde: queda esperando la ayuda de la persona (pregunta viva), no «imposible»
    eq("bucle: el mismo error con flujos distintos se detiene en el tope y pide ayuda, aunque no haya tope de vueltas", [g.estado, g.esperaTipo, m.ejecuciones], ["esperando", "pregunta", 3]);
    ok("bucle: al pedir ayuda dice qué probó, qué falta y qué necesita", /Intenté[\s\S]*HTTP #?4?0?3?[\s\S]*Falta:[\s\S]*me das para seguir/.test(g.pregunta ?? ""), g.pregunta);
  }
  {
    let n = 0; const m = mundo({ guion: Array(9).fill(0).map(() => () => (n++ < 3 ? seguir(LOG(`P${n}`)) : obj({ estado: "imposible", motivo: "sin vía", falta: "x" }))), ejecutar: (_f, i) => falla(`error distinto ${"abcdef"[i]}`), meta: { politicas: { maxCaminos: 3 } } });
    const g = await m.correr(m.meta());
    eq("bucle: tres errores distintos también agotan los caminos (y pide ayuda)", [g.estado, g.esperaTipo, (g.caminos ?? []).length], ["esperando", "pregunta", 3]);
  }

  // ---------------------------------------------------------------- 5. libertad de decisión
  {
    const q = (pregunta: string, categoria: string) => obj({ estado: "pregunta", pregunta, categoria });
    const m = mundo({ guion: [q("¿Cómo llamo a la app?", "menor"), seguir(LOG("Con nombre"), { decisiones: [{ que: "nombre de la app", valor: "Pradera Conector", porque: "es el contexto" }] }), obj({ estado: "cumplido", evidencia: "ok" })], ejecutar: () => ({}), meta: { politicas: { decideMenores: true } } });
    const g = await m.correr(m.meta());
    eq("libertad: el nombre de la app lo decide el bot, no espera a la persona, y queda anotado", [g.estado, g.decisiones?.[0]?.valor], ["cumplido", "Pradera Conector"]);
    for (const [txt, cat] of [["¿Acepto los términos de LinkedIn?", "terminos"], ["¿Pago el plan?", "plata"], ["¿Cuál es tu clave?", "credencial"], ["¿Borro la app anterior?", "irreversible"], ["¿Acepto los términos?", "menor"], ["¿Sigo?", ""]] as const) {
      const x = mundo({ guion: [q(txt, cat)], ejecutar: () => ({}), meta: { politicas: { decideMenores: true } } }), r = await x.correr(x.meta());
      eq(`libertad: «${txt}» (${cat || "sin categoría"}) siempre va a la persona`, [r.estado, r.esperaTipo], ["esperando", "pregunta"]);
    }
    const sin = mundo({ guion: [q("¿Cómo la llamo?", "menor")], ejecutar: () => ({}), meta: { politicas: { decideMenores: false } } }), r = await sin.correr(sin.meta());
    eq("libertad apagada: pregunta también lo menor", r.esperaTipo, "pregunta");
  }

  // ---------------------------------------------------------------- 6. modelo
  {
    const m = mundo({ guion: ["CAE", seguir(LOG("Con respaldo")), obj({ estado: "cumplido", evidencia: "ok" })], ejecutar: () => ({}), meta: { politicas: { respaldos: [{ connection: "codex", model: "m2" }] } } });
    const g = await m.correr(m.meta());
    eq("modelo: si se cae sigue con el respaldo, sin perder la vuelta", [g.estado, m.rutas[1]?.connection, g.cambiosModelo?.[0]?.por], ["cumplido", "codex", "caida"]);
  }
  {
    let n = 0; const m = mundo({ guion: Array(20).fill(0).map(() => () => seguir(LOG(`V${++n}`))), ejecutar: () => falla("mismo error"), meta: { motorOrigen: "fuerte", modeloOrigen: "gpt-2-luna", maxVueltas: 0, politicas: { maxCaminos: 3, escalar: [{ connection: "fuerte", model: "gpt-2-sol" }, { connection: "fuerte2", model: "gpt-2-astra" }], maxEscaladas: 1 } } });
    const g = await m.correr(m.meta());
    eq("modelo: pillado sube UNA vez (tope 1), le da más intentos y después se detiene", [g.estado, g.escaladas, g.cambiosModelo?.filter(c => c.por === "atasco").length, m.rutas.some(r => r?.connection === "fuerte"), m.rutas.some(r => r?.connection === "fuerte2"), m.ejecuciones], ["esperando", 1, 1, true, false, 5]);
  }
  {
    let n = 0; const m = mundo({ guion: [() => seguir(LOG(`W${++n}`)), () => seguir(LOG(`W${++n}`)), () => seguir(LOG(`W${++n}`)), () => seguir(LOG(`W${++n}`)), obj({ estado: "cumplido", evidencia: "ok" })], ejecutar: (_f, i) => (i < 2 ? falla("igual") : {}), meta: { motorOrigen: "fuerte", modeloOrigen: "gpt-2-luna", politicas: { escalar: [{ connection: "fuerte", model: "gpt-2-sol" }] } } });
    const g = await m.correr(m.meta());
    eq("modelo: tras destrabarse vuelve al modelo del bot (no sigue gastando en el caro)", [g.estado, g.modeloActivo, m.rutas.at(-1)], ["cumplido", undefined, undefined]);
  }

  // ---------------------------------------------------------------- 4. estado visible y 7. plantillas (reglas puras)
  ok("estado: el texto dice «En proceso de cumplir objetivo» y da el avance", Z.TXT_EN_PROCESO === "En proceso de cumplir objetivo" && Z.avanceObjetivo?.({ vueltas: [{}, {}], maxVueltas: 8 } as never).texto === "vuelta 3 de 8" && Z.avanceObjetivo?.({ vueltas: [], maxVueltas: 8, hitos: [{ texto: "a", hecho: true }, { texto: "b" }, { texto: "c" }] } as never).texto === "hito 2 de 3");
  {
    const src = await fs.readFile(path.join(_root, "webview", "objetivo.ts"), "utf8"), main = await fs.readFile(path.join(_root, "webview", "main.ts"), "utf8");
    ok("estado: la insignia del objetivo manda también mientras corre una ejecución", main.indexOf('b.goal?.estado === "trabajando"') > -1 && main.indexOf('b.goal?.estado === "trabajando"') < main.indexOf("if (running.includes(b.id) || pr) return { text: pr"));
    ok("panel: botones para iniciar sesión, permitir perfil o dominio y guardar como plantilla", ["gLoginNav", "gPerfilOk", "gDomOk", "gProm", "gAl", "gMenores", "gRespC", "gEscAuto"].every(x => src.includes(x)));
    ok("plantillas: los borradores de objetivo no se ofrecen como plantillas", /esBorradorObjetivo/.test(main));
  }
  {
    const t = Z.plantillaDesdeObjetivo?.({ ...LOG("x"), id: "objetivo-b1", version: 7 }, "Conector LinkedIn", ["plantilla-conector-linkedin"], "meta");
    eq("plantillas: copia con id propio, versión 1 y sin pisar otra", [t?.id, t?.version, t?.name], ["plantilla-conector-linkedin-2", 1, "Conector LinkedIn"]);
  }

  // ---------------------------------------------------------------- GoalManager: ejecución única, plantilla, permisos
  {
    const hm = (goalPol: Any, plantillaAnterior?: Any, extra: { goal?: Any; running?: boolean; template?: Any } = {}) => {
      const tpl = new Map<string, FlowTemplate>([["objetivo-h1", { ...LOG("hecho"), id: "objetivo-h1", version: 3 } as never], ["habitual", { ...LOG("hab"), id: "habitual", version: 2 } as never]]);
      const bot: Any = { id: "h1", name: "lunita", kind: "robot", engine: "fake", vars: {}, template: extra.template ?? { id: "objetivo-h1", version: 3 }, goal: { ...Obj.metaNueva({ text: "meta", politicas: goalPol } as never), estado: "cumplido", plantillaAnterior, ...(extra.goal ?? {}) } };
      const bots: Any[] = [bot], registros: Any[] = [], orden: string[] = [];
      const store: Any = { get bots() { return bots; }, bot: (id: string) => bots.find(x => x.id === id), template: (id: string) => tpl.get(id), get templates() { return [...tpl.values()]; }, upsertTemplate: async (t: FlowTemplate) => { tpl.set(t.id, t); },
        updateBot: async (u: Any) => { Object.assign(bot, u); }, revokeCode: async () => undefined,
        registrarCumplido: async (r: Any) => { orden.push("registro"); registros.push(r); }, removeBot: async (id: string) => { orden.push("borra"); bots.splice(bots.findIndex(x => x.id === id), 1); }, deleteTemplate: async (id: string) => { tpl.delete(id); } };
      const gm: Any = new (Host as Any).GoalManager({ store, runner: { mcp: { configs: () => ({}) }, perfilesBase: tmp, isRunning: () => !!extra.running }, conns: { onChange() {}, all: [] }, db: {}, skillsBuiltin: "", skillsUser: "" });
      return { gm, bot, bots, tpl, registros, orden };
    };
    const u = hm({ alCumplir: "unica" }, { id: "habitual", version: 2 }); await u.gm.alCumplir?.("h1", u.bot.goal);
    eq("única: el bot vuelve a su plantilla habitual", u.bot.template, { id: "habitual", version: 2 });
    const v = hm({ alCumplir: "unica" }); await v.gm.alCumplir?.("h1", v.bot.goal);
    eq("única sin plantilla previa: el bot queda libre; el borrador se conserva", [v.bot.template, v.tpl.has("objetivo-h1")], [undefined, true]);
    const p = hm({ alCumplir: "plantilla", nombrePlantilla: "Conector LinkedIn" }); await p.gm.alCumplir?.("h1", p.bot.goal);
    eq("plantilla: al cumplir queda reutilizable, el bot la usa y el objetivo ya está en el histórico", [p.bot.template?.id, p.bot.goalHistory?.at(-1)?.plantillaCreada?.id, p.bot.goal, p.tpl.get("plantilla-conector-linkedin")?.name], ["plantilla-conector-linkedin", "plantilla-conector-linkedin", undefined, "Conector LinkedIn"]);
    const d = hm({ alCumplir: "unica" }); await d.gm.alCumplir?.("h1", d.bot.goal); await d.gm.promover?.("h1", "Después");
    eq("única y después «Guardar como plantilla»: también se puede (desde el histórico)", [d.bot.template?.id, d.bot.goalHistory?.at(-1)?.plantillaCreada?.id], ["plantilla-despues", "plantilla-despues"]);
    eq("doble clic en guardar: no crea dos", /ya tiene su plantilla/.test(d.gm.promover ? await rejects(d.gm.promover("h1", "Otra")) : ""), true);

    // ================================================================ ciclo de vida del objetivo (0.37): histórico inmediato, preguntar, desaparecer, modos del flujo
    const cumplidoG = (extra: Record<string, unknown> = {}) => ({ estado: "cumplido", startedAt: "2026-11-27T10:00:00.000Z", endedAt: "2026-11-27T10:05:00.000Z", usd: 0.42, llamadas: 7, vueltas: [{ n: 1, at: "x", plan: "p", ejecutada: true, ok: true, veredicto: "cumplido", evidencia: "El archivo existe y tiene 5 líneas" }], ...extra });
    // normPoliticas: los cuatro valores, datos viejos y basura
    eq("«cuando lo logre»: acepta unica, plantilla, desaparecer y preguntar; datos viejos y basura quedan sin valor", ["unica", "plantilla", "desaparecer", "preguntar", "otra", undefined, 7].map(x => Z.normPoliticas?.({ alCumplir: x }).alCumplir), ["unica", "plantilla", "desaparecer", "preguntar", undefined, undefined, undefined]);
    eq("«cuando lo logre»: una política vieja sin el campo no cambia (el host sigue tratándola como plantilla)", Z.normPoliticas?.({ decideMenores: true }).alCumplir, undefined);

    // 2. el objetivo cumplido pasa DE INMEDIATO al histórico y el bot queda libre
    {
      const h = hm({ alCumplir: "plantilla", nombrePlantilla: "Cinco líneas" }, undefined, { goal: cumplidoG() }); await h.gm.alCumplir("h1", h.bot.goal);
      const a = h.bot.goalHistory?.at(-1);
      eq("cumplir: bot.goal queda libre y el objetivo va al histórico con su gasto, fechas, plantilla y un resumen del resultado", [h.bot.goal, h.bot.goalHistory?.length, a?.text, a?.usd, a?.llamadas, a?.startedAt, a?.endedAt, a?.plantillaCreada?.id, a?.resumen], [undefined, 1, "meta", 0.42, 7, "2026-11-27T10:00:00.000Z", "2026-11-27T10:05:00.000Z", "plantilla-cinco-lineas", "El archivo existe y tiene 5 líneas"]);
    }
    {
      const g0 = (n: number) => ({ ...cumplidoG(), text: `meta ${n}`, startedAt: `2026-11-${String(n).padStart(2, "0")}T10:00:00.000Z` }) as never;
      let hist: Goal[] | undefined; for (let n = 1; n <= 25; n++) hist = Z.archivarEnHistorico?.(hist, g0(n));
      eq("histórico: tope de 20 (sale lo más viejo)", [hist?.length, hist?.[0].text, hist?.at(-1)?.text], [20, "meta 6", "meta 25"]);
      eq("histórico: archivar dos veces el mismo objetivo no lo duplica", Z.archivarEnHistorico?.(Z.archivarEnHistorico?.([], g0(1)), g0(1)).length, 1);
    }
    // migración idempotente de un goal cumplido que ya estaba guardado
    {
      const viejo: Any = { goal: cumplidoG({ text: "viejo", startedAt: "2026-10-01T00:00:00.000Z" }), goalHistory: [{ ...cumplidoG(), text: "anterior" }] };
      const m1 = Z.migrarCumplido?.(viejo); const b1: Any = { ...viejo, ...m1 }; const m2 = Z.migrarCumplido?.(b1);
      eq("migración: un goal cumplido pasa al histórico y el bot queda libre", [b1.goal, b1.goalHistory.map((x: Goal) => x.text)], [undefined, ["anterior", "viejo"]]);
      eq("migración: segunda pasada no hace nada (idempotente)", m2, undefined);
      eq("migración: un goal no cumplido no se toca", Z.migrarCumplido?.({ goal: { estado: "trabajando" }, goalHistory: [] }), undefined);
      const h = hm({ alCumplir: "unica" }, undefined, { goal: cumplidoG({ text: "viejo" }) });
      await h.gm.normalizarAlArrancar(); await h.gm.normalizarAlArrancar();
      eq("migración al abrir el IDE: dos veces seguidas dejan UN solo objetivo en el histórico y el bot libre", [h.bot.goal, h.bot.goalHistory?.map((x: Goal) => x.text)], [undefined, ["viejo"]]);
    }

    // 3. «preguntar»: sin modal; una tarjeta de decisión con tres salidas
    {
      let modales = 0; hooks.answer = () => { modales++; return undefined; };
      const h = hm({ alCumplir: "preguntar" }, undefined, { goal: cumplidoG({ sugiereRecurrente: true }) }); await h.gm.alCumplir("h1", h.bot.goal);
      eq("preguntar: NO abre ningún modal; el objetivo queda en el histórico y aparece la tarjeta (con la recomendación del agente)", [modales, h.bot.goal, h.bot.goalHistory?.length, !!h.bot.decisionCumplido?.at, h.bot.decisionCumplido?.sugiereRecurrente, h.bots.length], [0, undefined, 1, true, true, 1]);
      eq("preguntar: la recomendación es solo un dato; el bot sigue con su borrador, sin plantilla creada ni borrado", [h.bot.goalHistory?.at(-1)?.plantillaCreada, h.bot.template?.id, h.registros.length], [undefined, "objetivo-h1", 0]);
      await h.gm.decidir("h1", "plantilla", "Mi plantilla");
      eq("preguntar → «Dejarlo como plantilla y mantener el bot»: plantilla creada, bot la usa, tarjeta cerrada", [h.bot.template?.id, h.bot.goalHistory?.at(-1)?.plantillaCreada?.id, h.bot.decisionCumplido, h.bots.length], ["plantilla-mi-plantilla", "plantilla-mi-plantilla", undefined, 1]);
      const u2 = hm({ alCumplir: "preguntar" }, { id: "habitual", version: 2 }, { goal: cumplidoG() }); await u2.gm.alCumplir("h1", u2.bot.goal); await u2.gm.decidir("h1", "unica");
      eq("preguntar → «Solo esta vez»: el bot vuelve a lo que tenía, sin plantilla nueva y tarjeta cerrada", [u2.bot.template, u2.bot.decisionCumplido, u2.bots.length, u2.registros.length], [{ id: "habitual", version: 2 }, undefined, 1, 0]);
      const x = hm({ alCumplir: "preguntar" }, undefined, { goal: cumplidoG() }); await x.gm.alCumplir("h1", x.bot.goal); await x.gm.decidir("h1", "desaparecer");
      eq("preguntar → «Desaparecer»: queda el registro y el bot se borra", [x.bots.length, x.registros.length, x.orden], [0, 1, ["registro", "borra"]]);
      hooks.answer = undefined;
      eq("decidir sin tarjeta pendiente: rechaza", /no tiene una decisión pendiente/.test(await rejects(hm({ alCumplir: "unica" }).gm.decidir("h1", "unica"))), true);
    }

    // 4. «desaparecer»: registro ANTES de borrar; con otro flujo corriendo no se borra
    {
      const h = hm({ alCumplir: "desaparecer" }, undefined, { goal: cumplidoG() }); await h.gm.alCumplir("h1", h.bot.goal);
      const r = h.registros[0];
      eq("desaparecer: se guarda el registro (nombre, meta, resultado, gasto, fecha) y recién después se borra el bot y su borrador", [h.orden, h.bots.length, r?.botId, r?.nombre, r?.meta, r?.resultado, r?.usd, r?.llamadas, r?.vueltas, r?.fecha, r?.plantilla, h.tpl.has("objetivo-h1")], [["registro", "borra"], 0, "h1", "lunita", "meta", "El archivo existe y tiene 5 líneas", 0.42, 7, 1, "2026-11-27T10:05:00.000Z", undefined, false]);
      const conP = hm({ alCumplir: "desaparecer" }, undefined, { goal: cumplidoG(), template: { id: "habitual", version: 2 } }); await conP.gm.alCumplir("h1", conP.bot.goal);
      eq("desaparecer: si el bot ya tenía una plantilla, el registro la nombra y la plantilla NO se borra", [conP.registros[0]?.plantilla?.id, conP.tpl.has("habitual")], ["habitual", true]);
      const oc = hm({ alCumplir: "desaparecer" }, undefined, { goal: cumplidoG(), running: true }); await oc.gm.alCumplir("h1", oc.bot.goal);
      eq("desaparecer con otro flujo corriendo: NO se borra ni se registra; queda la tarjeta explicando por qué", [oc.bots.length, oc.registros.length, oc.bot.goal, oc.bot.goalHistory?.length, /otro flujo corriendo/.test(oc.bot.decisionCumplido?.bloqueo ?? "")], [1, 0, undefined, 1, true]);
      (oc.gm.s.runner as Any).isRunning = () => false; await oc.gm.decidir("h1", "desaparecer");
      eq("…y cuando el flujo termina, «Desaparecer» desde la tarjeta sí lo borra", [oc.bots.length, oc.registros.length], [0, 1]);
      // O1: «Desaparecer» pide un segundo clic en el mismo botón (el primero solo lo arma)
      eq("O1: primer clic arma el botón con el nombre y no envía; el segundo envía", [Z.pasoDesaparecer?.(false, "lunita"), Z.pasoDesaparecer?.(true, "lunita")], [{ enviar: false, armado: true, texto: "Vuelve a pulsar para borrar a lunita" }, { enviar: true, armado: false, texto: "Desaparecer" }]);
      ok("O1: el botón del panel usa ese paso antes de mandar goal:decidir", /pasoDesaparecer\(x\.dataset\.armado === "1", b\.name\)[\s\S]{0,400}if \(!paso\.enviar\) return;[\s\S]{0,120}goal:decidir/.test(await fs.readFile(path.join(_root, "webview", "objetivo.ts"), "utf8")));
      // O2: un bot con publicaciones por resolver no desaparece, con el mismo mecanismo de bloqueo
      for (const [estado, cuantas] of [["pendiente", 1], ["aprobada", 1], ["publicando", 1], ["incompleta", 2], ["error", 1]] as const) {
        const pb = hm({ alCumplir: "desaparecer" }, undefined, { goal: cumplidoG() });
        (pb.gm.s.runner as Any).publicaciones = { lista: () => [...Array(cuantas)].map(() => ({ botId: "h1", estado })).concat([{ botId: "otro", estado: "pendiente" }] as never) };
        await pb.gm.alCumplir("h1", pb.bot.goal);
        eq(`O2: con ${cuantas} publicación(es) «${estado}» no se borra ni se registra; el motivo cuenta cuántas quedan y manda a Publicaciones`, [pb.bots.length, pb.registros.length, pb.bot.decisionCumplido?.bloqueo?.includes(`${cuantas} ${cuantas === 1 ? "publicación por resolver" : "publicaciones por resolver"}`), /Publicaciones/.test(pb.bot.decisionCumplido?.bloqueo ?? "")], [1, 0, true, true]);
        (pb.gm.s.runner as Any).publicaciones = { lista: () => [{ botId: "h1", estado: "publicada" }, { botId: "h1", estado: "rechazada" }, { botId: "h1", estado: "preparada" }] };
        await pb.gm.decidir("h1", "desaparecer");
        eq(`O2: resueltas (publicada/rechazada/preparada) tras «${estado}», «Desaparecer» sí lo borra`, [pb.bots.length, pb.registros.length], [0, 1]);
      }
      // O3: un histórico dañado o un bot corrupto se salta con aviso sin abortar la migración de los demás
      {
        const avisos: string[] = [];
        const m1: Any = Z.migrarCumplido?.({ goal: cumplidoG({ text: "dañado" }), goalHistory: "no soy lista" }, (x: string) => avisos.push(x));
        eq("O3: goalHistory que no es lista se toma como vacío, avisa y migra igual", [m1?.goal, m1?.goalHistory?.map((x: Goal) => x.text), avisos.length], [undefined, ["dañado"], 1]);
        eq("O3: bot corrupto (null/sin objeto) no revienta y avisa", [Z.migrarCumplido?.(null as never, (x: string) => avisos.push(x)), Z.migrarCumplido?.({ goal: "basura" } as never), avisos.length], [undefined, undefined, 2]);
        const h = hm({ alCumplir: "unica" }, undefined, { goal: cumplidoG({ text: "sano" }) });
        const store: Any = h.gm.s.store, malo: Any = { id: "malo", name: "malo", goal: cumplidoG({ text: "malo" }), goalHistory: 7 }, roto: Any = { id: "roto", name: "roto", goal: "texto" };
        h.bots.unshift(roto, malo); store.updateBot = async (u: Any) => { Object.assign(h.bots.find((x: Any) => x.id === u.id), u); };
        const warn = console.warn; const dicho: string[] = []; console.warn = (x: string) => { dicho.push(String(x)); };
        try { await h.gm.normalizarAlArrancar(); } finally { console.warn = warn; }
        eq("O3: normalizarAlArrancar sigue con los demás bots: el sano y el de histórico dañado migran, el roto se salta y queda el aviso", [h.bot.goal, h.bot.goalHistory?.map((x: Goal) => x.text), malo.goalHistory?.map((x: Goal) => x.text), dicho.length > 0], [undefined, ["sano"], ["malo"], true]);
      }
    }
    {
      const reg = (i: number) => ({ botId: "b" + i, nombre: "n" + i, meta: "m", resultado: "r", vueltas: 1, fecha: "2026-11-27T10:00:00.000Z" });
      let l: Any[] | undefined; for (let i = 0; i < 55; i++) l = Z.agregarCumplido?.(l, reg(i));
      eq("registro de bots cumplidos: tope de 50, el más reciente primero, sin repetir el mismo bot", [l?.length, l?.[0].botId, Z.agregarCumplido?.(l, reg(54)).length], [50, "b54", 50]);
      const rc = Z.registroDeCumplido?.({ id: "z", name: "Mees" }, cumplidoG({ text: "Abre la caja", plantillaCreada: { id: "p", version: 1 } }));
      eq("registroDeCumplido: toma el resultado de la evidencia y conserva la plantilla que dejó", [rc?.nombre, rc?.meta, rc?.resultado, rc?.plantilla], ["Mees", "Abre la caja", "El archivo existe y tiene 5 líneas", { id: "p", version: 1 }]);
    }

    // 5. modos del flujo: reemplaza / modifica / agrega
    eq("modos: reemplaza = nueva, modifica = mejorar, agrega = agrega (y los nombres internos siguen valiendo)", ["reemplaza", "modifica", "agrega", "nueva", "mejorar", "otro", undefined].map(x => Z.modoFlujoAPlantilla?.(x)), ["nueva", "mejorar", "agrega", "nueva", "mejorar", undefined, undefined]);
    {
      const base = F([{ id: "s1", kind: "logic", title: "Uno", op: "set", value: "1", saveAs: "a" }, { id: "s2", kind: "logic", title: "Dos", op: "set", value: "2", saveAs: "b" }], "Base");
      const ids = Z.idsDePasos?.(base);
      eq("agrega: los pasos del flujo base se leen por id", ids, ["t", "s1", "s2"]);
      eq("agrega: faltantes = los pasos previos que ya no están", [Z.pasosFaltantes?.(ids, base), Z.pasosFaltantes?.(ids, F([{ id: "s1", kind: "logic", title: "Uno", op: "set", value: "1", saveAs: "a" }, { id: "s3", kind: "logic", title: "Nuevo", op: "set", value: "3", saveAs: "c" }], "X"))], [[], ["s2"]]);
      const perfil = { nombre: "Gol", tipo: "robot", plantilla: { id: "mi-plantilla", nombre: "Base", version: 3, resumen: "uno, dos" }, entradas: [], cuentas: [], conexiones: [], mcp: [], skills: [] };
      const sp = O.seccionPerfil(perfil, { plantillaModo: "agrega", pasosBase: ids });
      ok("agrega: la IA recibe la orden de conservar TODOS los pasos (con sus ids) y solo añadir", /AGREGAR una parte/.test(sp) && /conservando TODOS/.test(sp) && /t, s1, s2/.test(sp), sp.slice(0, 500));
      // el bucle: un flujo al que le falta un paso previo se rechaza ANTES de ejecutarse; el completo sí corre
      const faltaS2 = LOG("falta"), completo = F([{ id: "s1", kind: "logic", title: "Uno", op: "set", value: "1", saveAs: "a" }, { id: "s2", kind: "logic", title: "Dos", op: "set", value: "2", saveAs: "b" }, { id: "s3", kind: "logic", title: "Nuevo", op: "set", value: "3", saveAs: "c" }], "Completo");
      const m = mundo({ guion: [seguir(faltaS2), seguir(completo), obj({ estado: "cumplido", evidencia: "ok" })], ejecutar: () => ({ ok: true }), meta: { plantillaModo: "agrega", pasosBase: ids, flujoId: "mi-plantilla" } });
      const g = await m.correr(m.meta());
      eq("agrega en el bucle: el flujo sin un paso previo NO se ejecuta; el que los conserva sí, y se cumple", [g.vueltas[0]?.veredicto, /faltan pasos que debías conservar \(s1, s2\)/.test(g.vueltas[0]?.motivo ?? ""), m.ejecuciones, g.estado], ["invalido", true, 1, "cumplido"]);
      const rech = hm({ alCumplir: "plantilla" }, undefined, { goal: cumplidoG({ plantillaModo: "agrega", pasosBase: ["paso-que-ya-no-esta"], flujoId: "habitual" }) });
      eq("agrega: no se promueve a plantilla si faltan pasos previos", /faltan pasos que tenía antes \(paso-que-ya-no-esta\)/.test(await rejects(rech.gm.promover("h1", "X"))), true);
      const okp = hm({ alCumplir: "plantilla" }, undefined, { goal: cumplidoG({ plantillaModo: "agrega", pasosBase: ["s"], flujoId: "objetivo-h1" }) }); await okp.gm.promover("h1", "Con partes");
      eq("agrega: con los pasos previos presentes sí se promueve", okp.bot.template?.id, "plantilla-con-partes");
      const enS = hm({ alCumplir: "preguntar" }, undefined, { goal: cumplidoG({ plantillaModo: "agrega", pasosBase: ["s"], flujoId: "habitual" }), template: { id: "habitual", version: 2 } }); await enS.gm.alCumplir("h1", enS.bot.goal);
      eq("modificar/agregar sobre la plantilla del bot: ya quedó en su sitio, solo se archiva (sin tarjeta)", [enS.bot.goal, enS.bot.goalHistory?.length, enS.bot.decisionCumplido, enS.bot.template], [undefined, 1, undefined, { id: "habitual", version: 2 }]);
    }
  }

  // ---------------------------------------------------------------- navegador real contra un LinkedIn de mentira
  const exe = findBrowser();
  if (!exe) { ok("hay Chrome o Edge para la parte real (si no, se omite)", true); return; }
  console.log("objetivo · rutas: caso LinkedIn simulado en un navegador real, sin internet");
  const hitsTercero: string[] = [], creados: string[] = [];
  const tercero = http.createServer((q, r) => { hitsTercero.push(`${q.method} ${q.url}`); r.setHeader("content-type", "text/html"); r.setHeader("access-control-allow-origin", "*"); r.end("<h1>tercero</h1>"); });
  await new Promise<void>(res => tercero.listen(0, "127.0.0.1", res)); const pt = (tercero.address() as Any).port, T = `http://localhost:${pt}`;
  const telemetria = `<iframe src="${T}/gsi/iframe"></iframe><iframe src="${T}/dest5.html"></iframe><script>setTimeout(()=>{fetch("${T}/qualtrics",{method:"POST",mode:"no-cors",body:"x"}).catch(()=>{});navigator.sendBeacon&&navigator.sendBeacon("${T}/demdex","y")},20)</script>`;
  const USUARIO_FALSO = "persona-de-prueba", PASE_FALSO = ["solo", "local", String(pt)].join("-");
  const linkedin = http.createServer((q, r) => {
    const u = new URL(q.url!, "http://x"), dentro = /sesion=ok/.test(q.headers.cookie ?? ""); r.setHeader("content-type", "text/html; charset=utf-8");
    if (u.pathname === "/login" && q.method === "POST") { let b = ""; q.on("data", c => b += c); q.on("end", () => { if (b.includes(encodeURIComponent(PASE_FALSO))) r.setHeader("set-cookie", "sesion=ok; Path=/; Max-Age=3600"); r.statusCode = 303; r.setHeader("location", "/developers/apps/new"); r.end(); }); return; }
    if (u.pathname === "/login") return r.end(`<title>Iniciar sesión</title><h1>Iniciar sesión</h1><form method="post" action="/login"><input name="u" id="u"><input name="p" id="p" type="password"><button id="go">Entrar</button></form><a id="sso" href="${T}/o/oauth2/auth">Google</a>${telemetria}`);
    if (u.pathname === "/developers/apps") return r.end(dentro ? `<title>Apps</title><h1 id="ok">Mis aplicaciones</h1>${telemetria}` : `<script>location.href="/login?session_redirect=TOKEN123"</script>`);
    if (u.pathname === "/developers/apps/new") { if (!dentro) { r.statusCode = 302; r.setHeader("location", "/login?session_redirect=TOKEN123"); return r.end(); } return r.end(`<title>Nueva app</title><form onsubmit="return false"><input id="nombre"><label><input id="terminos" type="checkbox">Acepto los términos</label><button id="crear">Crear app</button></form>${telemetria}`); }
    if (u.pathname === "/palabras") return r.end("<title>Blog</title><h1>Qué es un captcha y el 2FA</h1>");
    if (u.pathname === "/developers/crear") { creados.push("app"); return r.end("creada"); }
    r.end("<title>Inicio</title><h1>LinkedIn de mentira</h1>" + telemetria);
  });
  await new Promise<void>(res => linkedin.listen(0, "127.0.0.1", res)); const pl = (linkedin.address() as Any).port, L = `http://127.0.0.1:${pl}`;
  const base = path.join(tmp, "rutas-nav"); fsSync.mkdirSync(base, { recursive: true });
  const O1 = (extra: Any = {}) => ({ perfilesBase: base, forzarOculto: true, ...extra });
  const B = (perfil: string, pasos: unknown[]) => ({ id: "n", title: "Revisar aplicaciones de LinkedIn", kind: "browser", perfil, dominios: ["127.0.0.1"], pasos });
  try {
    // el caso exacto: abrir, esperar y que el paso NO caiga por la telemetría ni por los marcos
    let per: Any; const r = await Nav.runBrowser(B("p1", [{ op: "abrir", url: `${L}/` }, { op: "esperar", ms: 700 }, { op: "leer", como: "texto", selector: "h1" }]), O1({ alPedirPersona: (p: Any) => { per = p; } }) as never).catch(e => ({ error: String(e.message) }) as Any);
    ok("caso real: marcos y POST de terceros se bloquean y el paso «esperar» sigue", !r.error && r.datos === "LinkedIn de mentira", r.error);
    ok("…y ningún POST ni marco llegó al tercero", hitsTercero.length === 0, hitsTercero.join());
    ok("…sin pedir nada a la persona", per === undefined, JSON.stringify(per));

    let pl2: Any; const ingreso = await Nav.runBrowser(B("p2", [{ op: "abrir", url: `${L}/developers/apps/new` }, { op: "esperar", selector: "#nombre", ms: 600 }]), O1({ alPedirPersona: (p: Any) => { pl2 = p; } }) as never).then(() => "", e => String(e.message));
    ok("login: el paso falla diciendo que los datos los pone la persona", /pide iniciar sesión.*persona/.test(ingreso), ingreso);
    eq("login: avisa al objetivo, sin parámetros de la dirección", [pl2?.tipo, pl2?.perfil, pl2?.origen], ["login", "p2", `${L}/login`]);

    let ps: Any; const sso = await Nav.runBrowser(B("p3", [{ op: "abrir", url: `${L}/login` }, { op: "clic", selector: "#sso" }, { op: "esperar", ms: 200 }]), O1({ alPedirPersona: (p: Any) => { ps = p; } }) as never).then(() => "", e => String(e.message));
    ok("SSO: la pestaña no sale; se detiene y lo dice", /intentó salir.*navegación a localhost|la página se salió/.test(sso) && !hitsTercero.some(h => h.includes("oauth2")), sso);
    eq("SSO: pide a la persona, con el dominio", [ps?.tipo, ps?.host], ["sso", "localhost"]);

    // ---- de punta a punta con el bucle de verdad: login por la persona, nombre decidido solo, términos preguntados, nada creado
    const flujoNuevo = F([{ ...B("linkedin", [{ op: "abrir", url: `${L}/developers/apps/new` }, { op: "esperar", selector: "#nombre", ms: 1500 }, { op: "escribir", selector: "#nombre", valor: "Pradera Conector" }, { op: "leer", como: "texto", selector: "form" }]), saveAs: "r" }], "Formulario de la app");
    let persona: GoalPersona | undefined;
    const guion = [seguir(flujoNuevo), seguir(flujoNuevo), obj({ estado: "pregunta", pregunta: "¿Cómo se llama la app?", categoria: "menor" }), seguir(flujoNuevo, { decisiones: [{ que: "nombre de la app", valor: "Pradera Conector", porque: "conecta LinkedIn con Pradera" }] }), obj({ estado: "pregunta", pregunta: "Para crearla hay que aceptar los términos de LinkedIn. ¿Los aceptas?", categoria: "terminos" })];
    const m = mundo({ guion, botId: "lunita", persona: () => { const p = persona; persona = undefined; return p; }, perfilExiste: p => fsSync.existsSync(path.join(base, "perfiles", p)), meta: { politicas: { decideMenores: true, alCumplir: "unica" } },
      ejecutar: async f => { const st = (f.steps ?? []).find(s => s.kind === "browser")!; try { const r2 = await Nav.runBrowser(st as never, O1({ alPedirPersona: (p: GoalPersona) => { persona = p; } }) as never); return { ok: true, steps: [{ id: "n", title: st.title, kind: "browser", status: "ok", ms: 1, output: JSON.stringify(r2.datos) }] } as never; } catch (e) { return falla((e as Error).message); } } });
    let g = await m.correr(m.meta());
    eq("LinkedIn 1: llega al ingreso y ESPERA a la persona (no reintenta ni gasta caminos)", [g.estado, g.esperaTipo, g.persona?.tipo, m.ejecuciones, (g.caminos ?? []).length], ["esperando", "navegador", "login", 1, 0]);
    // la persona inicia sesión en SU ventana (aquí, un navegador sin cabeza con datos de mentira, en el mismo perfil)
    const v = await (await import("../src/runner/social")).lanzarConPerfil({ exe, profile: path.join(base, "perfiles", "linkedin"), visible: false, ms: 15_000 });
    const pg = await v.newPage(); await pg.goto(`${L}/login`); await pg.type("#u", USUARIO_FALSO); await pg.type("#p", PASE_FALSO); await Promise.all([pg.waitForNavigation().catch(() => undefined), pg.click("#go")]); await closeBrowser(v);
    g = { ...g, sesiones: [...(g.sesiones ?? []), { perfil: "linkedin", at: "x", origen: "persona" }] };
    g = await m.correr(g);
    eq("LinkedIn 2: con la sesión, el mismo flujo corre; el nombre lo decide el bot; los términos los pregunta", [g.estado, g.esperaTipo, /términos/.test(g.pregunta ?? ""), g.decisiones?.[0]?.valor], ["esperando", "pregunta", true, "Pradera Conector"]);
    eq("LinkedIn 3: no se creó ninguna app ni se aceptó nada", creados.length, 0);
    const todo = JSON.stringify(g) + m.prompts.join("\n");
    ok("LinkedIn 4: ni la clave ni el usuario de prueba ni el token de la dirección llegaron al objetivo ni a la IA", !todo.includes(PASE_FALSO) && !todo.includes(USUARIO_FALSO) && !todo.includes("TOKEN123"));

    // permisos de perfil y de dominio: la IA no puede saltárselos
    {
      fsSync.mkdirSync(path.join(base, "perfiles", "personal-guardado"), { recursive: true });
      const fl = F([B("personal-guardado", [{ op: "abrir", url: `${L}/` }])], "Usa perfil ajeno");
      const x = mundo({ guion: [seguir(fl)], ejecutar: () => ({}), perfilExiste: p => fsSync.existsSync(path.join(base, "perfiles", p)), botId: "c1" }), r2 = await x.correr(x.meta());
      eq("perfil con posible sesión: no se usa sin permiso explícito de este objetivo", [r2.esperaTipo, r2.persona?.tipo, x.ejecuciones], ["navegador", "permiso_perfil", 0]);
      const y = mundo({ guion: [seguir(F([{ ...B("n1", [{ op: "abrir", url: `${L}/` }]), dominios: ["127.0.0.1", "accounts.google.com"] }], "Amplía la lista")), obj({ estado: "imposible", motivo: "no" })], ejecutar: () => ({}), botId: "c2" });
      const r3 = await y.correr({ ...y.meta(), dominiosVetados: ["accounts.google.com"] });
      eq("dominio que paró el objetivo: la IA no puede agregarlo sola a la lista", [y.ejecuciones, r3.vueltas[0]?.veredicto], [0, "rechazado"]);
    }
    // el lado IDE: la ventana se abre solo tras el «sí», y al cerrarla el objetivo sigue
    {
      const bot: Any = { id: "w1", name: "lunita", kind: "robot", engine: "fake", vars: {}, goal: { ...Obj.metaNueva({ text: "meta" } as never), estado: "esperando", esperaTipo: "navegador", persona: { tipo: "login", perfil: "linkedin", origen: `${L}/login` } } };
      const store: Any = { bots: [bot], bot: () => bot, template: () => undefined, templates: [], updateBot: async (u: Any) => { if (u.goal) bot.goal = u.goal; }, revokeCode: async () => undefined };
      const gm: Any = new (Host as Any).GoalManager({ store, runner: { mcp: { configs: () => ({}) }, perfilesBase: base }, conns: { onChange() {}, all: [] }, db: {}, skillsBuiltin: "", skillsUser: "" });
      let abierta: Any; let cerrar!: () => void; gm.abrirVentana = async (o: Any) => { abierta = o; return { cerrado: new Promise<void>(res => { cerrar = res; }), cerrar: async () => undefined, dir: "" }; };
      let sigue = 0; gm.correr = async () => { sigue++; };
      const antes = hooks.answer; hooks.answer = () => undefined; await gm.abrirLogin?.("w1");
      eq("consentimiento: sin el «sí» no se abre nada ni queda permiso", [abierta, bot.goal.sesiones], [undefined, undefined]);
      hooks.answer = (_l, _m, it) => it.find(x => x === "Abrir ventana"); await gm.abrirLogin?.("w1"); hooks.answer = antes;
      eq("consentimiento: con el «sí» se abre SU ventana y el permiso queda en este objetivo", [abierta?.perfil, abierta?.url, bot.goal.sesiones?.[0]?.origen], ["linkedin", `${L}/login`, "persona"]);
      cerrar(); await new Promise(res => setTimeout(res, 20));
      eq("al cerrar la ventana el objetivo sigue solo", sigue, 1);
      bot.goal = { ...bot.goal, persona: { tipo: "login", perfil: "linkedin", origen: "https://sitio-ajeno.example/login", dominios: ["127.0.0.1"] } }; hooks.answer = (_l, _m, it) => it.find(x => x === "Abrir ventana"); abierta = undefined;
      eq("la ventana de ingreso no abre sitios fuera de la lista del objetivo", [/no pertenece/.test(gm.abrirLogin ? await rejects(gm.abrirLogin("w1")) : ""), abierta], [true, undefined]);
      bot.goal = { ...bot.goal, persona: { tipo: "sso", perfil: "linkedin", host: "accounts.google.com" }, dominiosVetados: ["accounts.google.com"], caminos: [{ clave: "navegador:x", plan: "p", porque: "q", veces: 1, n: 1 }] }; hooks.answer = (_l, _m, it) => it.find(x => String(x).startsWith("Permitir"));
      await gm.permitirDominio?.("w1"); hooks.answer = antes;
      eq("permitir un dominio: queda aprobado solo tras el «sí» y ese intento deja de contar como camino fallido", [bot.goal.dominiosAprobados, bot.goal.caminos?.length], [["accounts.google.com"], 0]);
      let dado: Any; gm.correr = async (_i: string, x: Any) => { dado = x; };
      bot.goal = { ...Obj.metaNueva({ text: "meta", politicas: { maxCaminos: 2 } } as never), estado: "imposible", caminos: [{ clave: "a", plan: "p", porque: "q", veces: 2, n: 1 }] }; await gm.continuar("w1");
      ok("«Seguir» tras quedarse sin caminos da intentos nuevos (si no, se detendría al tiro)", dado?.extraCaminos === 2, JSON.stringify(dado?.extraCaminos));
      let falsa: Any; const palabras = await Nav.runBrowser(B("p9", [{ op: "abrir", url: `${L}/palabras` }, { op: "leer", como: "texto", selector: "h1" }]), O1({ alPedirPersona: (p: Any) => { falsa = p; } }) as never);
      eq("una página normal que habla de captcha o 2FA no detiene el objetivo", [palabras.datos, falsa], ["Qué es un captcha y el 2FA", undefined]);
      void shown;
    }
  } finally { await new Promise(res => tercero.close(res)); await new Promise(res => linkedin.close(res)); void lanzarConPerfil; void N; void O; }
}
