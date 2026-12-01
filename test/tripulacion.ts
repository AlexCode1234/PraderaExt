/**
 * Tripulación del Director de video (2026-11-21): presets, modelo fijo por función, reintento con el mismo modelo, respaldo por cupo (429) y animación.
 * Sin red ni IA real: modelos simulados, entrada → salida.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { catalogo } from "../src/runner/guion";
import type { NivelDirector } from "../src/runner/director";
import { validarGuionista, dirigirPorRoles, type EscalerasRoles, type RolVideo } from "../src/runner/directorRoles";
import { resolverTripulacion, asignarEscalera, nuevoCupo, esErrorDeCupo, PRESETS_TRIPULACION, type FuncionTripulacion, type Tripulacion } from "../src/runner/tripulacion";
import { escribirSimulacion, EJEMPLO_PONG, type SpecSimulacion, type ValidacionSimulacion } from "../src/runner/simulacion";

const cat = catalogo();
const FUENTE = "Google dice que Neon corre hasta 3 veces más rápido que Carbon. En su prueba, Neon tardó 12 segundos y Carbon 36 segundos.";
const guionista = (o: { datos?: unknown; extra?: Record<string, unknown> } = {}) => JSON.stringify({
  titulo: "Neon contra Carbon",
  beats: [
    { rol: "gancho", voz: "Google promete un lenguaje hasta tres veces más rápido que el anterior.", intencion: "Un objeto concreto bajo luz fría que sugiere velocidad", ...o.extra },
    { rol: "desarrollo", voz: "Según Google, Neon tardó 12 segundos donde Carbon tardó 36 segundos.", intencion: "Dos barras que comparan los tiempos anunciados por el proveedor" },
    { rol: "desarrollo", voz: "Es una promesa del proveedor, no una medición independiente de terceros.", intencion: "Una frase clave en grande sobre fondo oscuro" },
    { rol: "cierre", voz: "Prueba la misma tarea con los dos y compara tú mismo el resultado.", intencion: "Una llamada a la acción simple y clara" },
  ],
  datosDuros: o.datos ?? [{ etiqueta: "Carbon", valor: 36, unidad: "s" }, { etiqueta: "Neon", valor: 12, unidad: "s" }],
  musica: { genero: "percusion-anuncio", energia: "alta", descripcion: "driving electronic pulse, no vocals" },
});
const direccion = { paleta: { fondo: "#0a1020", texto: "#eef2ff", acento: "#4cc9f0", acento2: "#f72585" }, ritmo: "rapido", transicion: "zoom", tipografia: { titular: "Anton", cuerpo: "Space Grotesk" }, fondo: { tipo: "malla" }, luz: { velo: "abajo", "viñeta": 0.3 }, semilla: 11 };
const PROMPT_IMG = "wide cinematic shot of a glowing robotic hand placing a chess piece, 35mm lens, cold blue rim light, tense calm mood, cyan and magenta palette";
const escA = [
  { beat: 1, recurso: "imagen", formato: "imagen-fondo", datos: { texto: "Neon *vs* Carbon", sub: "según Google" }, prompt: PROMPT_IMG },
  { beat: 2, recurso: "grafico", formato: "grafico-barras", datos: { titulo: "Tiempo de la prueba", etiquetas: ["Carbon", "Neon"], valores: [36, 12], unidad: "s" } },
  { beat: 3, recurso: "tipografia", formato: "bloque", datos: { texto: "Una promesa, no una medición" } },
  { beat: 4, recurso: "tipografia", formato: "cta", datos: { texto: "Pruébalo tú", accion: "Compara el resultado" } },
];
const escB = [
  { beat: 1, recurso: "tipografia", formato: "gancho", datos: { frase: "¿Tres veces más *rápido*?" } },
  { beat: 2, recurso: "grafico", formato: "contador", datos: { valor: 12, sufijo: " s", etiqueta: "Neon en la prueba" } },
  { beat: 3, recurso: "tipografia", formato: "lista", datos: { titulo: "Qué falta", items: ["Misma tarea", "Mismo criterio", "Medición libre"] } },
  { beat: 4, recurso: "tipografia", formato: "cta", datos: { texto: "Pruébalo tú", accion: "Compara el resultado" } },
];
const arte = (escenas: unknown[]) => JSON.stringify({ estilo: "neon", direccion, subtitulos: { modo: "frase" }, escenas });
const SONIDO_OK = [
  { escena: 1, capa: "AMB", fuente: "server room hum", material: "metal racks", accion: "steady low drone", espacio: "large data hall", distancia: "far", intensidad: "soft", nivel_voz_db: -22, loop: true },
  { escena: 4, capa: "SFX", fuente: "soft ui button", material: "plastic", accion: "clicks once", espacio: "quiet room", distancia: "close", intensidad: "soft", nivel_voz_db: -14 },
];
const camaraOk = JSON.stringify({ sonido: SONIDO_OK, escenas: [
  { beat: 1, encuadre: "general", camara: "orbita", transicion: "zoom", corteAlGolpe: true },
  { beat: 2, encuadre: "detalle", camara: "izquierda", transicion: "deslizar", corteAlGolpe: false },
  { beat: 3, encuadre: "medio", camara: "acercar", transicion: "fundido", corteAlGolpe: false },
  { beat: 4, encuadre: "medio", camara: "alejar", transicion: "corte", corteAlGolpe: true },
] });
const gOk = validarGuionista(guionista(), { fuente: FUENTE, duracion: 30 }).valor!;
const FECHA = "2026-11-21T10:00:00.000Z", HOY = new Date(FECHA);
const entrada = { tema: "Neon contra Carbon", datos: FUENTE, duracion: 30, objetivo: "informar" as const, aspecto: "9:16", imagenesLocales: true };
const base = (rol: RolVideo) => (rol === "guionista" ? guionista() : rol === "arte" ? arte(escA) : camaraOk);

// ---------------------------------------------------------------- IA falsa
type Llamada = { rol: RolVideo; nivel: string; conexion?: string };
const rolDe = (sistema: string): RolVideo => (/GUIONISTA/.test(sistema) ? "guionista" : /DIRECTOR DE ARTE/.test(sistema) ? "arte" : "camara");
const buena = (rol: RolVideo) => (rol === "guionista" ? guionista() : rol === "arte" ? arte(escA) : camaraOk);
/** Escalera de la conexión del bot (luna → sol) que anota cada llamada. */
function escalerasBot(llamadas: Llamada[], resp: (rol: RolVideo, nivel: string) => string = (r) => buena(r)): EscalerasRoles {
  const nivel = (nombre: string): NivelDirector => ({ nombre, ia: async (s) => { const rol = rolDe(s); llamadas.push({ rol, nivel: nombre }); return resp(rol, nombre); } });
  return { guionista: [nivel("luna"), nivel("sol")], arte: [nivel("luna"), nivel("sol")], camara: [nivel("luna"), nivel("sol")] };
}
/** Conexión «claude» simulada: `resp` decide qué responde (o lanza) cada modelo. */
function fabrica(llamadas: Llamada[], resp: (rol: RolVideo, modelo: string) => string | Error = (r) => buena(r)) {
  return (conexion: string | undefined, modelo: string | undefined) => conexion === "inexistente" ? undefined : async (s: string) => {
    const rol = rolDe(s), x = resp(rol, modelo ?? ""); llamadas.push({ rol, nivel: modelo ?? "", conexion });
    if (x instanceof Error) throw x; return x;
  };
}
function armar(trip: Tripulacion, base: EscalerasRoles, fab: (c: string | undefined, m: string | undefined) => ((s: string, p: string) => Promise<string>) | undefined, avisos: string[], propias: FuncionTripulacion[] = [], preset = "tripulacion-claude") {
  const cupo = nuevoCupo(), a = (f: FuncionTripulacion, b: NivelDirector[], modo: "delegar" | "lanzar" = "delegar") => asignarEscalera(b, trip[f], { funcion: f, fabricar: fab, cupo, aviso: l => avisos.push(l), origen: propias.includes(f) ? "fijo en la tarjeta" : `preset ${preset}`, modo });
  return { esc: { guionista: a("guionista", base.guionista), arte: a("arte", base.arte), camara: a("camara", base.camara) } as EscalerasRoles, animacion: a("animacion", base.arte, "lanzar"), cupo };
}
const correr = (esc: EscalerasRoles, inicio?: Partial<Record<RolVideo, number>>) => dirigirPorRoles(entrada, esc, { cat, hoy: HOY, historial: [], ...(inicio ? { inicio } : {}) });
const medidas = { ms: [3], varianza: [], cambio: [], firmas: [], total: 0 };

// ---------------------------------------------------------------- tests
test("luna-primero (por defecto): sin asignaciones, la escalera es LA MISMA y el Director hace exactamente lo de antes", async () => {
  const r0 = resolverTripulacion(undefined), r1 = resolverTripulacion("luna-primero", "");
  assert.deepEqual(r0.tripulacion, {}); assert.deepEqual(r1.tripulacion, {}); assert.equal(r0.preset, "luna-primero"); assert.deepEqual(r0.avisos, []);
  const ll1: Llamada[] = [], ll2: Llamada[] = [], antes = escalerasBot(ll1), base = escalerasBot(ll2), avisos: string[] = [];
  const { esc } = armar(r0.tripulacion, base, fabrica([]), avisos, [], "luna-primero");
  assert.strictEqual(esc.guionista, base.guionista); assert.strictEqual(esc.arte, base.arte); assert.strictEqual(esc.camara, base.camara);
  const a = await correr(antes), b = await correr(esc);
  assert.deepEqual(ll2, ll1); assert.deepEqual(ll1.map(l => l.nivel), ["luna", "luna", "luna"]);
  assert.equal(b.nivel, a.nivel); assert.deepEqual(b.guion.escenas.map(e => e.formato), a.guion.escenas.map(e => e.formato)); assert.deepEqual(avisos, []);
  assert.equal(resolverTripulacion("no-existe").preset, "luna-primero"); assert.match(resolverTripulacion("no-existe").avisos[0], /no existe/);
});

test("tripulacion-claude: Fable guion/arte/cámara, Opus animación, Sonnet sonido/texto/crítico, todos por la conexión claude", async () => {
  const t = resolverTripulacion("tripulacion-claude").tripulacion;
  for (const f of ["guionista", "arte", "camara"] as const) assert.deepEqual(t[f], { conexion: "claude", modelo: "claude-fable-5-2" });
  assert.deepEqual(t.animacion, { conexion: "claude", modelo: "claude-opus-5-5" });
  for (const f of ["sonido", "texto", "critico"] as const) assert.deepEqual(t[f], { conexion: "claude", modelo: "claude-sonnet-5-5" });
  assert.ok(PRESETS_TRIPULACION["luna-primero"] && PRESETS_TRIPULACION["tripulacion-claude"]);
  // lo que fija la tarjeta pisa SOLO esa función (objeto o JSON)
  const m = resolverTripulacion("tripulacion-claude", '{"animacion":{"modelo":"claude-sonnet-5-5"},"critico":{"conexion":"otra"}}');
  assert.deepEqual(m.tripulacion.animacion, { conexion: "claude", modelo: "claude-sonnet-5-5" }); assert.deepEqual(m.tripulacion.critico, { conexion: "otra", modelo: "claude-sonnet-5-5" }); assert.deepEqual(m.propias, ["animacion", "critico"]);
  // corrida: los tres roles llaman a claude-fable-5-2 y la escalera del bot no se toca
  const claude: Llamada[] = [], bot: Llamada[] = [], vistos: string[] = [];
  const { esc } = armar(t, escalerasBot(bot), fabrica(claude), []);
  const r = await dirigirPorRoles(entrada, esc, { cat, hoy: HOY, historial: [], onRol: (rol, n) => vistos.push(`${rol}:${n.nombre}:${n.razon}`) });
  assert.equal(r.segura, false, r.avisos.join("|"));
  assert.deepEqual(claude.map(l => `${l.rol}:${l.nivel}:${l.conexion}`), ["guionista:claude-fable-5-2:claude", "arte:claude-fable-5-2:claude", "camara:claude-fable-5-2:claude"]); assert.deepEqual(bot, []);
  assert.deepEqual(vistos, ["guionista:claude-fable-5-2:preset tripulacion-claude", "arte:claude-fable-5-2:preset tripulacion-claude", "camara:claude-fable-5-2:preset tripulacion-claude"]);
  assert.match(r.nivel!, /guionista:claude-fable-5-2/);
});

test("rol fijo que falla la validación: reintenta con el MISMO modelo (3 llamadas) y recién después cae a la escalera del bot", async () => {
  const claude: Llamada[] = [], bot: Llamada[] = [], vistos: string[] = [];
  const { esc } = armar(resolverTripulacion("tripulacion-claude").tripulacion, escalerasBot(bot), fabrica(claude, rol => rol === "arte" ? "no sé qué hacer" : buena(rol)), []);
  const r = await dirigirPorRoles(entrada, esc, { cat, hoy: HOY, historial: [], onRol: (rol, n) => vistos.push(`${rol}:${n.nombre}:${n.razon}`) });
  assert.equal(r.segura, false, r.avisos.join("|"));
  assert.equal(claude.filter(l => l.rol === "arte").length, 3, "plan + 2 reintentos con claude-fable-5-2"); assert.deepEqual(bot.map(l => `${l.rol}:${l.nivel}`), ["arte:luna"], "después, el primer peldaño del bot (no se salta a sol)");
  assert.ok(vistos.includes("arte:luna:escalera (respaldo del modelo fijo)"), vistos.join(","));
  assert.ok(vistos.includes("guionista:claude-fable-5-2:preset tripulacion-claude"));
});

test("429 en un rol: baja a la escalera del bot con aviso y NO vuelve a llamar a esa conexión en la corrida", async () => {
  const claude: Llamada[] = [], bot: Llamada[] = [], avisos: string[] = [], vistos: string[] = [];
  const { esc } = armar(resolverTripulacion("tripulacion-claude").tripulacion, escalerasBot(bot), fabrica(claude, () => new Error("Claude usage limit reached (HTTP 429)")), avisos);
  const r = await dirigirPorRoles(entrada, esc, { cat, hoy: HOY, historial: [], onRol: (rol, n) => vistos.push(`${rol}:${n.nombre}:${n.razon}`) });
  assert.equal(r.segura, false, r.avisos.join("|"));
  assert.equal(claude.length, 1, "una sola llamada a claude en toda la corrida (la del guionista); arte y cámara ni la intentan");
  assert.deepEqual(bot.map(l => `${l.rol}:${l.nivel}`), ["guionista:luna", "arte:luna", "camara:luna"]);
  assert.match(avisos[0], /claude-fable-5-2 sin cupo: el guionista sigue con luna/); assert.ok(avisos.some(a => /el director de arte sigue con luna/.test(a)) && avisos.some(a => /el director de cámara sigue con luna/.test(a)));
  assert.deepEqual(vistos, ["guionista:luna:respaldo por cupo", "arte:luna:respaldo por cupo", "camara:luna:respaldo por cupo"]);
  for (const t of ["rate limit exceeded", "HTTP 429", "hit your usage limit", "Se agotó la cuota o el límite de uso de «Claude»"]) assert.equal(esErrorDeCupo(new Error(t)), true, t);
  assert.equal(esErrorDeCupo(new Error("sin red")), false);
});

test("un error que no es de cupo no cambia de conexión: se reintenta con el mismo modelo", async () => {
  const claude: Llamada[] = [], bot: Llamada[] = [], avisos: string[] = []; let n = 0;
  const { esc } = armar(resolverTripulacion("tripulacion-claude").tripulacion, escalerasBot(bot), fabrica(claude, rol => (rol === "guionista" && n++ === 0 ? new Error("fetch failed") : buena(rol))), avisos);
  const r = await correr(esc); assert.equal(r.segura, false);
  assert.equal(claude.filter(l => l.rol === "guionista").length, 2); assert.deepEqual(bot, []); assert.deepEqual(avisos, []);
});

test("conexión de la tripulación que no existe: sigue con la escalera del bot y lo avisa", async () => {
  const bot: Llamada[] = [], avisos: string[] = [];
  const { esc } = armar({ guionista: { conexion: "inexistente", modelo: "x" } }, escalerasBot(bot), fabrica([]), avisos);
  await correr(esc); assert.match(avisos[0], /la conexión «inexistente» de guionista no existe/); assert.equal(bot[0].nivel, "luna");
});

test("animación: el código de la simulación lo escribe SU modelo (Opus), reintenta con él y luego usa los peldaños fuertes del bot", async () => {
  const llamados: string[] = [], validar = async (s: SpecSimulacion): Promise<ValidacionSimulacion> => (s.codigo === EJEMPLO_PONG ? { ok: true, errores: [], medidas } : { ok: false, errores: ["La simulación está quieta"], medidas });
  const bot = { guionista: [], camara: [], arte: [{ nombre: "gpt-2-luna", ia: async () => { llamados.push("gpt-2-luna"); return "{}"; } }, { nombre: "gpt-2-sol", ia: async () => { llamados.push("gpt-2-sol"); return JSON.stringify({ codigo: EJEMPLO_PONG }); } }] } as EscalerasRoles;
  const { animacion } = armar(resolverTripulacion("tripulacion-claude").tripulacion, bot, (_c, m) => async () => { llamados.push(m ?? ""); return JSON.stringify({ codigo: "ctx.fillRect(0,0,t,t);" }); }, []);
  const r = await escribirSimulacion({ idea: "pong que aprende", dur: 5 }, animacion, validar);
  assert.equal(r.ok, true); assert.equal(r.nivel, "gpt-2-sol");
  assert.deepEqual(llamados, ["claude-opus-5-5", "claude-opus-5-5", "claude-opus-5-5", "gpt-2-sol"], "Opus escribe y reintenta 2 veces; luego el peldaño fuerte del bot (nunca gpt-2-luna)");
  // sin tripulación: igual que siempre (solo sol/astra, el primer intento en el primero)
  const l2: string[] = [], b2 = { guionista: [], camara: [], arte: [{ nombre: "gpt-2-luna", ia: async () => { l2.push("luna"); return "{}"; } }, { nombre: "gpt-2-sol", ia: async () => { l2.push("sol"); return JSON.stringify({ codigo: EJEMPLO_PONG }); } }] } as EscalerasRoles;
  const s2 = await escribirSimulacion({ idea: "x" }, armar({}, b2, fabrica([]), []).animacion, validar); assert.equal(s2.ok, true); assert.deepEqual(l2, ["sol"]);
});

test("animación sin cupo: Opus responde 429 una vez, no se vuelve a llamar y la simulación sigue con el peldaño fuerte del bot", async () => {
  const llamados: string[] = [], avisos: string[] = [];
  const validar = async (s: SpecSimulacion): Promise<ValidacionSimulacion> => ({ ok: s.codigo === EJEMPLO_PONG, errores: ["quieta"], medidas });
  const bot = { guionista: [], camara: [], arte: [{ nombre: "gpt-2-sol", ia: async () => { llamados.push("gpt-2-sol"); return JSON.stringify({ codigo: EJEMPLO_PONG }); } }] } as EscalerasRoles;
  const { animacion } = armar(resolverTripulacion("tripulacion-claude").tripulacion, bot, (_c, m) => async () => { llamados.push(m ?? ""); throw new Error("usage limit reached"); }, avisos);
  const r = await escribirSimulacion({ idea: "pong" }, animacion, validar);
  assert.equal(r.ok, true); assert.deepEqual(llamados, ["claude-opus-5-5", "gpt-2-sol"]); assert.match(avisos[0], /claude-opus-5-5 sin cupo: el animador sigue con gpt-2-sol/);
});

test("hoja de contacto falla con rol FIJO: el rol reintenta con su modelo (no «sube» a la escalera barata del bot) — Homura 2026-11-28, arte Fable → luna", async () => {
  const claude: Llamada[] = [], bot: Llamada[] = []; let medidas = 0;
  const { esc } = armar(resolverTripulacion("tripulacion-claude").tripulacion, escalerasBot(bot), fabrica(claude), []);
  const metr = (ok: boolean) => ({ duracion: 30, escenas: 4, reglas: [{ id: "tecnica-repetida", ok, detalle: ok ? "bien" : "misma técnica" }], ok, resumen: ok ? "todas pasan" : "FALLAN: tecnica-repetida" }) as never;
  const r = await dirigirPorRoles(entrada, esc, { cat, hoy: HOY, historial: [], medir: async () => metr(++medidas > 1) });
  assert.equal(medidas, 2);
  assert.deepEqual(bot, [], "ningún rol bajó a luna");
  assert.equal(claude.filter(l => l.rol === "arte").length, 2, "arte: plan + corrección, ambos con Fable");
  assert.equal(r.roles.nivel.arte, "claude-fable-5-2");
});

// ---- 2026-11-22: sonido/texto del preset llegan a las tarjetas de IA (antes solo se usaban guionista/arte/cámara/animación/crítico; «texto» y «sonido» no tenían quién los leyera)
import { aplicarTripulacionAPaso } from "../src/runner/tripulacion";
test("tarjeta de IA con tripulación: «texto» y «sonido» de tripulacion-claude van a Sonnet; luna-primero, conexión inexistente o lo fijado por la tarjeta no cambian nada", () => {
  const hay = (c: string) => c === "claude";
  const t = aplicarTripulacionAPaso({ engine: undefined as string | undefined, model: undefined as string | undefined }, "tripulacion-claude", "texto", hay);
  assert.deepEqual([t.paso.engine, t.paso.model], ["claude", "claude-sonnet-5-5"]);
  assert.deepEqual([aplicarTripulacionAPaso({}, "tripulacion-claude", "sonido", hay).paso.model], ["claude-sonnet-5-5"]);
  assert.deepEqual(aplicarTripulacionAPaso({}, "tripulacion-claude", undefined, hay).paso, { engine: "claude", model: "claude-sonnet-5-5" }, "función por defecto: texto");
  assert.deepEqual(aplicarTripulacionAPaso({}, "luna-primero", "texto", hay).paso, {}, "luna-primero = la conexión del bot");
  assert.deepEqual(aplicarTripulacionAPaso({}, undefined, undefined, hay).paso, {}, "sin preset ni función no toca la tarjeta");
  const sin = aplicarTripulacionAPaso({}, "tripulacion-claude", "texto", () => false); assert.deepEqual(sin.paso, {}); assert.match(sin.aviso!, /no existe/);
  assert.deepEqual(aplicarTripulacionAPaso({ engine: "codex", model: "gpt-2-luna" }, "tripulacion-claude", "texto", hay).paso, { engine: "codex", model: "gpt-2-luna" }, "lo que fija la tarjeta manda");
  assert.match(aplicarTripulacionAPaso({}, "tripulacion-claude", "inventada", hay).aviso!, /no existe/);
});

// ---- 2026-11-22: libro de llamadas (costo por modelo del Director: antes solo la traza de la tarjeta suelta traía costUsd)
import { filaDeLlamada, resumirLlamadas } from "../src/runner/llamadas";
test("libro de llamadas: suma por modelo con tokens y costo; las llamadas sin costo (Codex, locales) se cuentan aparte, no como 0 USD", () => {
  const t = new Date("2026-11-22T12:00:00Z");
  const filas = [
    filaDeLlamada({ connection: "claude", model: "claude-opus-5-5", ms: 1000, tokens: { input: 2, output: 700, cacheRead: 14000, cacheWrite: 6000 }, costUsd: 0.25 }, "claude", undefined, t),
    filaDeLlamada({ connection: "claude", model: "claude-opus-5-5", ms: 500, tokens: { output: 100 }, costUsd: 0.05 }, "claude", undefined, t),
    filaDeLlamada({ connection: "claude", model: "claude-fable-5-2", ms: 800, costUsd: 0.1 }, "claude", undefined, t),
    filaDeLlamada({ ms: 300 }, "codex", "gpt-2-luna", t),
  ];
  assert.deepEqual([filas[3].conexion, filas[3].modelo, "costUsd" in filas[3]], ["codex", "gpt-2-luna", false]);
  const r = resumirLlamadas(filas);
  assert.equal(r.llamadas, 4); assert.equal(r.usd, 0.4); assert.equal(r.sinCosto, 1);
  assert.deepEqual(r.porModelo["claude/claude-opus-5-5"], { llamadas: 2, input: 2, output: 800, cacheRead: 14000, cacheWrite: 6000, usd: 0.3, sinCosto: 0 });
  assert.equal(r.porModelo["claude/claude-fable-5-2"].usd, 0.1); assert.equal(r.porModelo["codex/gpt-2-luna"].sinCosto, 1);
});
