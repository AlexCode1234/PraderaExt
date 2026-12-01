/**
 * Pruebas 0.24.1 «entradas con TIPO» (las llama test/entradas.ts): cada tipo de entrada dibuja su control en el panel del bot (Chrome sin cabeza con la página de pruebas) y guarda
 * el valor justo (el id, no el nombre); la lista de voces sale de la conexión elegida y cambia al cambiarla; el id de una VOZ escrito donde va la conexión (el caso del dueño) se marca
 * y frena la ejecución; una entrada opcional vacía NO sale como faltante; grupos plegables; todas las plantillas de fábrica tipadas; migración de las ya instaladas.
 * Sin llaves reales, sin red, sin IA. Sin navegador, la parte de Chrome se OMITE.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { validateFlow } from "../src/agent/contract";
import { FlowRunner } from "../src/runner/engine";
import { Store } from "../src/store";
import { conEditor } from "./editor";
import { esFaltante, tipoDe, revisarConexion, revisarConexiones, avisoConexion, conexionesDeClase, agruparEntradas, migrarEntradas, TIPOS_ENTRADA, GRUPOS_ORDEN, pareceIdDeVoz } from "../src/runner/entradas";
import { vistaPreviaSegura } from "../src/runner/eleven";
import { entradasHtml, controlEntrada, type CtxEntradas } from "../webview/entradas";
import { idHtml } from "../webview/conexiones";
import type { FlowTemplate, RunEvent, RunRecord, TemplateVar, Connection } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const out = { appendLine: () => {}, append: () => {}, show: () => {} };

/** El id de voz de ElevenLabs que el dueño escribió donde iba la conexión (captura del panel de «Video diario de tecnología e IA»). */
const ID_DE_VOZ_DEL_DUENO = "qWWAqFomnJ99VwQLREfT";

const CONEXIONES: Connection[] = [
  { id: "claude", name: "Claude Code", type: "cli", cli: "claude", builtin: true },
  { id: "eleven-personal", name: "ElevenLabs personal", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", voice: "z3kTTwYbQrmL7ckdGcJi", voicesAt: "2026-11-18T10:00:00Z",
    voices: [{ id: ID_DE_VOZ_DEL_DUENO, name: "Mateo", idioma: "es", categoria: "premade", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/mateo.mp3" }, { id: "z3kTTwYbQrmL7ckdGcJi", name: "Lucía", idioma: "es", categoria: "cloned" }] },
  { id: "eleven-trabajo", name: "ElevenLabs del trabajo", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", voices: [{ id: "AAAAbbbbCCCCddddEEEE", name: "Rodrigo", idioma: "es" }] },
  { id: "voz-openai", name: "Voz OpenAI", type: "cloud", provider: "openai", kind: "voice", voice: "alloy" },
  { id: "imagenes", name: "Imágenes locales", type: "cloud", provider: "openai", kind: "image" },
  { id: "ollama", name: "Ollama local", type: "cloud", provider: "openai", ollama: true, model: "qwen2.5", models: [{ id: "qwen2.5", origin: "servicio" }, { id: "llama3.1", origin: "servicio" }] },
];

const SERVICIOS = ["telegram", "slack", "discord", "google", "notion", "github", "s3", "openverse", "meta", "cifrado"];

export async function entradasTiposTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  console.log("entradas con tipo: control por tipo, voces por conexión, valores mal puestos, grupos y migración");
  const dir = path.join(root, "templates"), fab: FlowTemplate[] = fs.readdirSync(dir).filter(f => f.endsWith(".flow.json")).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const por = (id: string) => fab.find(t => t.id === id)!;
  const trig = { id: "t", kind: "trigger", title: "inicio", trigger: "manual" };
  const T = (id: string, vars: Record<string, TemplateVar>, steps: unknown[] = [trig, { id: "n", kind: "notify", title: "n", message: "x" }]): FlowTemplate => ({ schema: "pradera.flow/1", id, name: id, version: 1, vars, steps }) as unknown as FlowTemplate;

  // ---------------------------------------------------------------- validateFlow + esquema
  const buena = T("v", {
    A: { tipo: "texto" }, B: { tipo: "texto-largo" }, C: { tipo: "numero" }, D: { tipo: "si-no", default: "si" }, E: { tipo: "opcion", opciones: ["a", { valor: "b", etiqueta: "Be" }] },
    CON: { tipo: "conexion", clase: "voz", etiqueta: "Voz", grupo: "Voz y música", orden: 2, vacio: "La voz del equipo" }, VOZ: { tipo: "voz", de: "CON" }, MOD: { tipo: "modelo", de: "CON" },
    MUS: { tipo: "conexion", clase: "musica", mismaQue: "CON" }, CTA: { tipo: "cuenta", servicio: "meta" }, PG: { tipo: "pagina-meta", de: "CTA" }, PER: { tipo: "perfil-navegador" },
    CAR: { tipo: "carpeta" }, ARC: { tipo: "archivo" }, URL: { tipo: "url" }, BD: { tipo: "base-de-datos" }, AV: { avanzada: true },
  });
  ok("validateFlow acepta los 15 tipos con sus campos (clase, de, servicio, opciones, mismaQue, etiqueta, grupo, orden, vacio, avanzada)", validateFlow(buena) === null, String(validateFlow(buena)));
  ok("…y la lista de tipos del código tiene los 16 pedidos", TIPOS_ENTRADA.length === 16 && ["texto", "texto-largo", "numero", "si-no", "opcion", "conexion", "voz", "voces", "modelo", "cuenta", "perfil-navegador", "carpeta", "archivo", "url", "pagina-meta", "base-de-datos"].every(t => (TIPOS_ENTRADA as readonly string[]).includes(t)));
  const malo = (v: Record<string, TemplateVar>) => validateFlow(T("v", v));
  ok("validateFlow rechaza: tipo inexistente · opcion sin opciones · opciones repetidas · conexion sin clase · clase inventada · voz sin «de» · «de» a sí misma o a algo que no es conexión · cuenta con servicio inventado · tipo en una secreta · etiqueta larga",
    [malo({ A: { tipo: "inventado" as never } }), malo({ A: { tipo: "opcion" } }), malo({ A: { tipo: "opcion", opciones: ["a", "a"] } }), malo({ A: { tipo: "conexion" } }), malo({ A: { tipo: "conexion", clase: "x" as never } }),
      malo({ A: { tipo: "voz" } }), malo({ A: { tipo: "voz", de: "A" } }), malo({ A: { tipo: "texto" }, B: { tipo: "voz", de: "A" } }), malo({ A: { tipo: "cuenta", servicio: "facebook" } }), malo({ A: { tipo: "carpeta", secret: true } }),
      malo({ A: { etiqueta: "x".repeat(80) } }), malo({ A: { orden: "1" as never } }), malo({ A: { clase: "voz" } }), malo({ A: { tipo: "conexion", clase: "voz", mismaQue: "B" }, B: { tipo: "texto" } })].every(m => typeof m === "string" && m.length > 5),
    JSON.stringify([malo({ A: { tipo: "voz" } }), malo({ A: { tipo: "opcion" } })]));
  ok("una entrada secreta puede declarar tipo «texto» (no cambia nada)", malo({ A: { secret: true, tipo: "texto" } }) === null);
  const esquema = JSON.parse(fs.readFileSync(path.join(root, "schemas", "flow.schema.json"), "utf8")), pv = esquema.properties.vars.additionalProperties.properties;
  eq("el esquema JSON declara tipo (16 valores), etiqueta, grupo, orden, opciones, clase, de, servicio, vacio, mismaQue y avanzada", [pv.tipo.enum.length, ["etiqueta", "grupo", "orden", "opciones", "clase", "de", "servicio", "vacio", "mismaQue", "avanzada"].every(k => !!pv[k]), pv.clase.enum], [16, true, ["texto", "voz", "musica", "imagen", "eleven"]]);

  // ---------------------------------------------------------------- «Falta: ELEVEN»: la causa y el criterio
  const sinValores = (t: FlowTemplate) => Object.entries(t.vars ?? {}).filter(([, d]) => esFaltante(d, d.default, false)).map(([k]) => k);
  eq("esFaltante: una entrada opcional vacía NO falta; una `required` vacía sí; un secreto sin guardar sí (el motor lo pide) y con required:false no", [
    esFaltante({}, ""), esFaltante({ required: true }, ""), esFaltante({ required: true }, "   "), esFaltante({ required: true }, "algo"), esFaltante({ secret: true }, undefined, false), esFaltante({ secret: true }, undefined, true), esFaltante({ secret: true, required: false }, undefined, false),
  ], [false, true, true, false, true, false, false]);
  eq("video-diario-tecnologia con todo vacío: ninguna entrada falta (ELEVEN, VOZ y VOZ_ID tienen comportamiento definido estando vacías)", sinValores(por("video-diario-tecnologia")), []);
  ok("en TODAS las de fábrica, lo único que sale en rojo con las entradas vacías son las `required` y los secretos", fab.every(t => sinValores(t).every(k => t.vars![k].required === true || t.vars![k].secret === true)));
  const optVacias = fab.flatMap(t => Object.entries(t.vars ?? {}).filter(([, d]) => !d.required && !d.secret && !(d.default ?? "").trim()).map(([k]) => `${t.id}:${k}`));
  ok(`criterio sobre las ${optVacias.length} entradas opcionales sin valor de fábrica de las plantillas (ELEVEN, VOZ, VOZ_ID, PRESENTADOR…): ninguna se marca faltante`, optVacias.length > 10 && fab.every(t => sinValores(t).every(k => !optVacias.includes(`${t.id}:${k}`))));

  // ---------------------------------------------------------------- todas las de fábrica
  ok("todas las plantillas de fábrica validan", fab.every(t => validateFlow(t) === null), fab.map(t => [t.id, validateFlow(t)]).filter(x => x[1]).join(" | "));
  // por ESTRUCTURA: lo que una tarjeta usa como conexión, voz, cuenta, perfil, página, carpeta o archivo debe venir de una entrada con ese tipo
  const ESPERADO: Record<string, string[]> = { connection: ["conexion"], narrarCon: ["conexion"], narrarVoz: ["voz"], account: ["cuenta"], perfil: ["perfil-navegador", "carpeta"], pagina: ["pagina-meta"], presentador: ["archivo"], video: ["archivo"] };
  const sinTipo: string[] = []; let usos = 0;
  const caminar = (o: unknown, tid: string, vars: Record<string, TemplateVar>, k = ""): void => {
    if (Array.isArray(o)) return o.forEach(x => caminar(x, tid, vars, k));
    if (o && typeof o === "object") return void Object.entries(o).forEach(([kk, v]) => caminar(v, tid, vars, kk));
    const m = typeof o === "string" ? /^\{\{vars\.(\w+)\}\}$/.exec(o) : null; if (!m || !ESPERADO[k]) return;
    usos++; if (!ESPERADO[k].includes(tipoDe(vars[m[1]]))) sinTipo.push(`${tid}.${k}←${m[1]} (${tipoDe(vars[m[1]])})`);
  };
  for (const t of fab) for (const f of t.flows ?? [{ steps: t.steps }]) caminar(f.steps, t.id, t.vars ?? {});
  ok(`ninguna entrada de conexión/voz/cuenta/perfil/página/archivo de una tarjeta queda sin tipo (${usos} usos revisados)`, usos >= 20 && sinTipo.length === 0, sinTipo.join(" | "));
  const porNombre: string[] = [];
  for (const t of fab) for (const [k, d] of Object.entries(t.vars ?? {})) if (/^(VOZ|VOZ_ID|ELEVEN|CONEXION\w*|CUENTA\w*|PERFIL|PAGINA|CARPETA|SALIDA|PRESENTADOR|IMAGEN|CAPTURA|VIDEO|ENTRADA|PROCESADOS|EXCEL)$/.test(k) && !d.tipo) porNombre.push(`${t.id}:${k}`);
  ok("…y por nombre: VOZ, VOZ_ID, ELEVEN, CONEXION*, PERFIL, PAGINA, carpetas y archivos nunca van sin tipo", porNombre.length === 0, porNombre.join(", "));
  const total = fab.reduce((n, t) => n + Object.keys(t.vars ?? {}).length, 0), tipadas = fab.reduce((n, t) => n + Object.values(t.vars ?? {}).filter(d => d.tipo).length, 0), conTipos = fab.filter(t => Object.values(t.vars ?? {}).some(d => d.tipo)).length, conVars = fab.filter(t => Object.keys(t.vars ?? {}).length).length;
  console.log(`  info  ${tipadas} de ${total} entradas con tipo explícito (el resto es texto simple) en ${conTipos} de ${conVars} plantillas con entradas (${fab.length} plantillas de fábrica)`);
  ok("más de la mitad de las entradas ya declara su tipo y toda plantilla con entradas tiene alguna con etiqueta o tipo", tipadas / total > 0.5 && fab.filter(t => Object.keys(t.vars ?? {}).length).every(t => Object.values(t.vars!).some(d => d.tipo || d.etiqueta)));
  const dtv = por("video-diario-tecnologia").vars!;
  eq("video-diario-tecnologia: VOZ es conexión de voz, VOZ_ID es voz de VOZ, ELEVEN es conexión de música «la misma que VOZ», PUBLICAR y APROBAR son listas cerradas",
    [dtv.VOZ.tipo, dtv.VOZ.clase, dtv.VOZ_ID.tipo, dtv.VOZ_ID.de, dtv.ELEVEN.tipo, dtv.ELEVEN.clase, dtv.ELEVEN.mismaQue, dtv.PUBLICAR.tipo, (dtv.PUBLICAR.opciones as Array<{ valor: string }>).map(o => o.valor), dtv.APROBAR.tipo],
    ["conexion", "voz", "voz", "VOZ", "conexion", "musica", "VOZ", "opcion", ["api", "navegador", "ninguno"], "si-no"]);
  eq("las descripciones de las tres entradas de voz y música dicen para qué sirven en lenguaje llano", [/^Quién narra/.test(dtv.VOZ.description!), /^Elige una voz guardada/.test(dtv.VOZ_ID.description!), /^ElevenLabs para componer música/.test(dtv.ELEVEN.description!)], [true, true, true]);
  eq("los grupos de video-diario-tecnologia: Fuentes · Voz y música · Publicación · Avanzado (las obligatorias, que aquí no hay, irían arriba)", agruparEntradas(dtv).map(g => g.nombre), ["Fuentes", "Voz y música", "Publicación", "Avanzado"]);
  eq("«Avanzado» va plegado y es el último; los demás grupos abren", agruparEntradas(dtv).map(g => g.plegado), [false, false, false, true]);
  const og = agruparEntradas({ OPC: { grupo: "Publicación" }, AV: { avanzada: true }, OBL: { required: true }, OTRO: { grupo: "Propio" }, UNO: { grupo: "Fuentes", orden: 5 }, DOS: { grupo: "Fuentes", orden: 1 } });
  eq("agruparEntradas: obligatorias primero y sin grupo, grupos de fábrica en orden, los propios antes de «Avanzado», `orden` manda dentro del grupo", [og.map(g => g.nombre), og.find(g => g.nombre === "Fuentes")!.items.map(([k]) => k)], [["", "Fuentes", "Publicación", "Propio", "Avanzado"], ["DOS", "UNO"]]);
  eq("GRUPOS_ORDEN", [...GRUPOS_ORDEN], ["Fuentes", "Voz y música", "Publicación", "Avanzado"]);

  // ---------------------------------------------------------------- el valor mal puesto (caso del dueño)
  const dueno = revisarConexion(ID_DE_VOZ_DEL_DUENO, "voz", CONEXIONES);
  ok("el id de VOZ del dueño (puesto donde va la conexión) se detecta como una voz y NO como una conexión", dueno.estado === "mal" && dueno.motivo === "voz" && /parece el id de una voz, no una conexión: elige la conexión aquí y la voz en el campo de abajo/.test(dueno.mensaje), JSON.stringify(dueno));
  ok("…también si esa voz no está en ninguna lista (por forma: 20 letras y números mezclados)", pareceIdDeVoz("kQ2mP9xT4vB7nL1cD5eF", []) && !pareceIdDeVoz("eleven-personal", CONEXIONES) && !pareceIdDeVoz("claude"));
  eq("revisarConexion: vacío vale · por id · por NOMBRE (se normaliza al id) · de otra clase · desconocida · {{global.X}} se deja pasar", [
    revisarConexion("", "voz", CONEXIONES).estado, revisarConexion("eleven-personal", "voz", CONEXIONES), revisarConexion("ElevenLabs personal", "musica", CONEXIONES), (revisarConexion("claude", "voz", CONEXIONES) as { motivo?: string }).motivo, (revisarConexion("mi-conexion-vieja", "voz", CONEXIONES) as { motivo?: string }).motivo, revisarConexion("{{global.VOZ}}", "voz", CONEXIONES).estado,
  ], ["vacio", { estado: "ok", id: "eleven-personal" }, { estado: "nombre", id: "eleven-personal" }, "otra-clase", "desconocida", "plantilla"]);
  eq("las clases: voz = OpenAI o ElevenLabs · musica y eleven = solo ElevenLabs · imagen · texto", [conexionesDeClase(CONEXIONES, "voz").map(c => c.id), conexionesDeClase(CONEXIONES, "musica").map(c => c.id), conexionesDeClase(CONEXIONES, "eleven").length, conexionesDeClase(CONEXIONES, "imagen").map(c => c.id), conexionesDeClase(CONEXIONES, "texto").map(c => c.id)],
    [["eleven-personal", "eleven-trabajo", "voz-openai"], ["eleven-personal", "eleven-trabajo"], 2, ["imagenes"], ["claude", "ollama"]]);
  const rc = revisarConexiones(dtvPlantilla(), { VOZ: "Voz OpenAI", ELEVEN: ID_DE_VOZ_DEL_DUENO, VOZ_ID: "x" }, CONEXIONES);
  ok("revisarConexiones: cambia el nombre por el id y devuelve el problema de la entrada mala con su nombre", rc.valores.VOZ === "voz-openai" && rc.problemas.length === 1 && rc.problemas[0].nombre === "ELEVEN" && /id de una voz/.test(rc.problemas[0].mensaje), JSON.stringify(rc));
  ok("el aviso del motor nombra la entrada, la etiqueta, dónde corregirla y que ni se usó otra voz en silencio", (() => { const a = avisoConexion(rc.problemas[0], "Música de fondo", "Lia"); return /«Música de fondo» \(ELEVEN\)/.test(a) && /panel de Lia → Entradas/.test(a) && /no partió/.test(a) && /otra voz en silencio/.test(a); })());
  function dtvPlantilla() { return T("d", { VOZ: { tipo: "conexion", clase: "voz" }, VOZ_ID: { tipo: "voz", de: "VOZ" }, ELEVEN: { tipo: "conexion", clase: "musica" } }); }

  // ---------------------------------------------------------------- vista previa de las voces (solo la pública)
  eq("la vista previa se acepta solo si es https hacia ElevenLabs o su almacenamiento público; lo demás se descarta", [
    vistaPreviaSegura("https://storage.googleapis.com/eleven-public-prod/premade/voices/x/y.mp3"), vistaPreviaSegura("http://storage.googleapis.com/a.mp3"), vistaPreviaSegura("https://evil.example.com/a.mp3"), vistaPreviaSegura("https://user:pw@storage.googleapis.com/a.mp3"), vistaPreviaSegura(undefined), vistaPreviaSegura("javascript:alert(1)"),
  ], ["https://storage.googleapis.com/eleven-public-prod/premade/voices/x/y.mp3", undefined, undefined, undefined, undefined, undefined]);
  const csp = fs.readFileSync(path.join(root, "src", "panel.ts"), "utf8");
  ok("la política de contenido del panel permite audio solo de ElevenLabs y su almacenamiento público (media-src), no un https cualquiera", /media-src \$\{w\.cspSource\} https:\/\/storage\.googleapis\.com https:\/\/\*\.elevenlabs\.io https:\/\/\*\.elevenlabs\.com;/.test(csp) && !/media-src[^;]*\bhttps:;/.test(csp) && !/media-src \*/.test(csp));

  // ---------------------------------------------------------------- HTML puro de cada control
  const vars: Record<string, TemplateVar> = {
    VOZ: { tipo: "conexion", clase: "voz", etiqueta: "Voz de la narración", description: "Quién narra", vacio: "La voz del equipo" }, VOZ_ID: { tipo: "voz", de: "VOZ", etiqueta: "Qué voz usa" },
    MUS: { tipo: "conexion", clase: "musica", mismaQue: "VOZ", vacio: "Música generada por Pradera" }, IMG: { tipo: "conexion", clase: "imagen" },
    MOD: { tipo: "modelo", de: "TXT" }, TXT: { tipo: "conexion", clase: "texto" }, CTA: { tipo: "cuenta", servicio: "telegram" }, CTM: { tipo: "cuenta", servicio: "meta" }, PG: { tipo: "pagina-meta" }, PER: { tipo: "perfil-navegador" }, BD: { tipo: "base-de-datos" },
    CAR: { tipo: "carpeta" }, ARC: { tipo: "archivo" }, URL: { tipo: "url" }, NUM: { tipo: "numero" }, SN: { tipo: "si-no", default: "no" }, OP: { tipo: "opcion", opciones: ["api", { valor: "nav", etiqueta: "Navegador" }], default: "api" }, LARGO: { tipo: "texto-largo" }, TXT2: {},
  };
  const ctx = (valores: Record<string, string> = {}, mas: Partial<CtxEntradas> = {}): CtxEntradas => ({ conexiones: CONEXIONES, cuentas: [{ id: "telegram-avisos", name: "Bot de avisos", service: "telegram", fields: {}, secretsSet: { token: true }, ready: true }, { id: "meta-tienda", name: "Tienda", service: "meta", fields: { paginas: JSON.stringify([{ id: "111", name: "Mi tienda" }, { id: "222", name: "Mi taller" }]) }, secretsSet: {}, ready: true }], perfiles: ["miapp", "redes"], bases: [{ id: "pradera", name: "Base de Pradera" }], valores, secretos: [], vars, ...mas });
  const ctl = (k: string, valores: Record<string, string> = {}, mas: Partial<CtxEntradas> = {}) => controlEntrada(k, vars[k], ctx(valores, mas));
  const opciones = (html: string) => [...html.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map(m => [m[1], m[2]]);
  eq("tipo conexion: lista por NOMBRE de las conexiones de la clase, valor = id, y la opción vacía rotulada", opciones(ctl("VOZ")), [["", "La voz del equipo"], ["eleven-personal", "ElevenLabs personal"], ["eleven-trabajo", "ElevenLabs del trabajo"], ["voz-openai", "Voz OpenAI"]]);
  eq("…la de música ofrece solo ElevenLabs y rotula el vacío «Música generada por Pradera»", opciones(ctl("MUS")), [["", "Música generada por Pradera"], ["eleven-personal", "ElevenLabs personal"], ["eleven-trabajo", "ElevenLabs del trabajo"]]);
  eq("tipo voz: las voces de la conexión elegida en la entrada indicada, por nombre (valor = id), con «La de la conexión (voz)» como vacío",
    opciones(ctl("VOZ_ID", { VOZ: "eleven-personal" })), [["", "La de la conexión (Lucía)"], [ID_DE_VOZ_DEL_DUENO, "Mateo · es · premade"], ["z3kTTwYbQrmL7ckdGcJi", "Lucía · es · cloned"]]);
  eq("…y la lista CAMBIA al elegir otra conexión", opciones(ctl("VOZ_ID", { VOZ: "eleven-trabajo" })), [["", "La de la conexión"], ["AAAAbbbbCCCCddddEEEE", "Rodrigo · es"]]);
  ok("tipo voz con una conexión que no es ElevenLabs, o sin conexión elegida: campo de texto como hoy (y dice qué falta)", /<input[^>]*data-var="VOZ_ID"/.test(ctl("VOZ_ID", { VOZ: "voz-openai" })) && /<input[^>]*data-var="VOZ_ID"/.test(ctl("VOZ_ID")) && /Elige primero la conexión/.test(ctl("VOZ_ID")));
  ok("tipo voz: «Actualizar voces» siempre que hay conexión ElevenLabs; «Oír» solo si la voz elegida trae vista previa pública", /data-act="voices" data-conn="eleven-personal"/.test(ctl("VOZ_ID", { VOZ: "eleven-personal" })) && /data-oir data-url="https:\/\/storage\.googleapis\.com[^"]*mateo\.mp3"/.test(ctl("VOZ_ID", { VOZ: "eleven-personal", VOZ_ID: ID_DE_VOZ_DEL_DUENO })) && /data-oir hidden/.test(ctl("VOZ_ID", { VOZ: "eleven-personal", VOZ_ID: "z3kTTwYbQrmL7ckdGcJi" })));
  ok("tipo voz con ElevenLabs sin voces traídas: ofrece «Actualizar voces» y deja escribir el id", /Aún no traje las voces/.test(ctl("VOZ_ID", { VOZ: "x" }, { conexiones: [{ id: "x", name: "X", type: "cloud", kind: "elevenlabs" }] as Connection[] })) && /<input[^>]*data-var="VOZ_ID"/.test(ctl("VOZ_ID", { VOZ: "x" }, { conexiones: [{ id: "x", name: "X", type: "cloud", kind: "elevenlabs" }] as Connection[] })));
  ok("un valor guardado que no está en la lista se MUESTRA tal cual con un aviso (no se pierde en silencio)", (() => { const h = ctl("VOZ_ID", { VOZ: "eleven-personal", VOZ_ID: "idViejoDeOtraCuenta1234" }); return /<option value="idViejoDeOtraCuenta1234" selected>[^<]*\(no está en la lista\)/.test(h) && /no está entre las voces/.test(h); })());
  ok("…en una conexión borrada: la lista la muestra tal cual y el aviso dice «no corresponde a ninguna conexión: elige una»", (() => { const h = ctl("VOZ", { VOZ: "conexion-borrada" }); return /<option value="conexion-borrada" selected>[^<]*\(no está en la lista\)/.test(h) && /no corresponde a ninguna conexión de voz: elige una de la lista/.test(h); })());
  ok("el caso exacto del dueño (id de voz en la entrada de conexión) se marca con la explicación concreta", /esto parece el id de una voz|Esto parece el id de una voz, no una conexión: elige la conexión aquí y la voz en el campo de abajo/.test(ctl("VOZ", { VOZ: ID_DE_VOZ_DEL_DUENO })) && new RegExp(`<option value="${ID_DE_VOZ_DEL_DUENO}" selected>`).test(ctl("VOZ", { VOZ: ID_DE_VOZ_DEL_DUENO })));
  ok("si escriben el NOMBRE de la conexión, la lista lo muestra elegido (el motor lo cambia por el id)", /<option value="eleven-personal" selected>/.test(ctl("VOZ", { VOZ: "elevenlabs personal" })) && !/ientrada-aviso/.test(ctl("VOZ", { VOZ: "elevenlabs personal" })));
  ok("sin ninguna conexión de esa clase: dice que no hay y ofrece «Crear conexión»", (() => { const h = ctl("IMG", {}, { conexiones: [] }); return /Aún no tienes una conexión de imágenes/.test(h) && /data-crear-conexion/.test(h); })() && !/data-crear-conexion/.test(ctl("VOZ")));
  ok("mismaQue: con una conexión de ElevenLabs elegida en VOZ y la música vacía, ofrece «Usar la misma» (que guarda el id)", /data-usar-misma="MUS" data-valor="eleven-personal"/.test(ctl("MUS", { VOZ: "eleven-personal" })) && !/data-usar-misma/.test(ctl("MUS", { VOZ: "voz-openai" })) && !/data-usar-misma/.test(ctl("MUS", { VOZ: "eleven-personal", MUS: "eleven-trabajo" })));
  eq("tipo modelo: los modelos de la conexión elegida en «de»", opciones(ctl("MOD", { TXT: "ollama" })), [["", "El de la conexión (qwen2.5)"], ["qwen2.5", "qwen2.5"], ["llama3.1", "llama3.1"]]);
  eq("tipo cuenta: solo las cuentas de ese servicio, por nombre (valor = id)", opciones(ctl("CTA")), [["", "La única de ese servicio"], ["telegram-avisos", "Bot de avisos"]]);
  ok("tipo cuenta sin cuentas: ofrece «Crear cuenta»", /data-crear-cuenta/.test(ctl("CTA", {}, { cuentas: [] })));
  eq("tipo pagina-meta: las páginas de la cuenta de Meta, por nombre (valor = id de la página)", opciones(ctl("PG")), [["", "La única de la cuenta"], ["111", "Mi tienda"], ["222", "Mi taller"]]);
  eq("tipo perfil-navegador: los perfiles de Tools y MCP → Navegador", opciones(ctl("PER")), [["", "Ninguno"], ["miapp", "miapp"], ["redes", "redes"]]);
  eq("tipo base-de-datos: las bases por nombre (valor = id)", opciones(ctl("BD")), [["", "La de Pradera"], ["pradera", "Base de Pradera"]]);
  ok("tipos carpeta y archivo: campo + botón «Elegir…» (diálogo del IDE)", /data-elegir="CAR" data-modo="carpeta"/.test(ctl("CAR")) && /data-elegir="ARC" data-modo="archivo"/.test(ctl("ARC")));
  ok("tipos si-no y opcion: lista cerrada; el valor de fábrica queda elegido y uno raro se muestra con aviso", /<option value="no" selected>No/.test(ctl("SN")) && !/<option value="">/.test(ctl("SN")) && /<option value="api" selected>api/.test(ctl("OP")) && /<option value="nav" >Navegador|<option value="nav">Navegador/.test(ctl("OP")) && /no es sí ni no/.test(ctl("SN", { SN: "quizás" })) && /no es una de las opciones/.test(ctl("OP", { OP: "otra" })));
  ok("tipos numero, url y texto-largo: su campo (y aviso si el número o la dirección no calzan)", /inputmode="decimal"/.test(ctl("NUM")) && /no es un número/.test(ctl("NUM", { NUM: "abc" })) && !/no es un número/.test(ctl("NUM", { NUM: "38" })) && /inputmode="url"/.test(ctl("URL")) && /no parece una dirección web/.test(ctl("URL", { URL: "miapp" })) && !/no parece/.test(ctl("URL", { URL: "https://example.com" })) && /<textarea[^>]*data-var="LARGO"/.test(ctl("LARGO")) && /<input[^>]*data-var="TXT2"/.test(ctl("TXT2")));
  const todo = entradasHtml(vars, ctx(), "p");
  ok("una fila dibuja el nombre legible, el técnico chico y la descripción llana", /<span>Voz de la narración<\/span><small>VOZ<\/small><span class="idesc">Quién narra<\/span>/.test(todo));
  eq("controlEntrada nunca deja un tipo sin control: todos los tipos dibujan un <select>, <input> o <textarea> con data-var", [...TIPOS_ENTRADA].map(t => { const d: TemplateVar = t === "opcion" ? { tipo: t, opciones: ["a"] } : t === "cuenta" ? { tipo: t, servicio: "telegram" } : t === "conexion" ? { tipo: t, clase: "voz" } : { tipo: t, de: "VOZ" }; return /data-var="X"/.test(controlEntrada("X", d, ctx({}, { vars: { X: d, VOZ: vars.VOZ } }))); }), TIPOS_ENTRADA.map(() => true));
  ok("el id de una conexión se ve y se copia desde su tarjeta de Tools y MCP (línea «id: …» con botón Copiar)", /id: <code data-cid>eleven-personal<\/code>/.test(idHtml({ id: "eleven-personal", name: "ElevenLabs personal" })) && /data-ccopy="eleven-personal"[^>]*>Copiar</.test(idHtml({ id: "eleven-personal", name: "ElevenLabs personal" })));

  // ---------------------------------------------------------------- migración de las plantillas ya instaladas
  const fabMig = T("m", { VOZ: { description: "Quién narra", tipo: "conexion", clase: "voz", etiqueta: "Voz", grupo: "Voz y música", required: undefined }, ID: { description: "nueva", etiqueta: "Id", tipo: "voz", de: "VOZ", default: "ZZ" }, NUEVA: { tipo: "numero" } });
  const inst = { VOZ: { description: "Id de una conexión de voz", default: "" }, ID: { description: "vieja", default: "mio", grupo: "Mi grupo" } } as Record<string, TemplateVar>;
  const mig = migrarEntradas(inst, fabMig.vars, true)!;
  ok("migración: la instalada recibe tipo, clase, etiqueta y grupo de la de fábrica", mig.VOZ.tipo === "conexion" && mig.VOZ.clase === "voz" && mig.VOZ.etiqueta === "Voz" && mig.VOZ.grupo === "Voz y música" && mig.ID.tipo === "voz" && mig.ID.de === "VOZ");
  ok("…SIN pisar lo que la persona fijó (grupo propio, valor por defecto propio) y sin traer entradas que no tenía", mig.ID.grupo === "Mi grupo" && mig.ID.default === "mio" && !("NUEVA" in mig));
  ok("…la descripción nueva solo si la plantilla está sin editar y no se había migrado; editada (versión mayor) conserva la suya", mig.VOZ.description === "Quién narra" && migrarEntradas(inst, fabMig.vars, false)!.VOZ.description === "Id de una conexión de voz" && migrarEntradas(mig, fabMig.vars, true) === null);
  const d0 = path.join(tmp, "migra-tipos"), mem = new Map<string, unknown>(), sec = new Map<string, string>();
  const ctxS = { globalStorageUri: { fsPath: d0 }, globalState: { get: (k: string, dd: unknown) => (mem.has(k) ? mem.get(k) : dd), update: async (k: string, v: unknown) => void mem.set(k, v) }, secrets: { get: async (k: string) => sec.get(k), store: async (k: string, v: string) => void sec.set(k, v), delete: async (k: string) => void sec.delete(k) } };
  const store = new Store(ctxS as never);
  const antes = T("video-diario-tecnologia", { VOZ: { description: "Id de una conexión de voz (por ejemplo ElevenLabs) para narrar; vacío = la voz que trae el equipo", default: "" }, VOZ_ID: { description: "Id de la voz de ElevenLabs", default: "" }, ELEVEN: { description: "Id de una conexión ElevenLabs", default: "" } });
  await store.saveTemplates([antes]);
  const bot = await store.addBot({ kind: "robot", name: "Lia", template: { id: antes.id, version: 1 }, vars: { VOZ: ID_DE_VOZ_DEL_DUENO, VOZ_ID: ID_DE_VOZ_DEL_DUENO } });
  await store.migrarEntradas(antes.id, por("video-diario-tecnologia"));
  const t2 = store.template(antes.id)!;
  ok("al activar la extensión, la plantilla ya instalada recibe los tipos, etiquetas y grupos de la de fábrica", t2.vars!.VOZ.tipo === "conexion" && t2.vars!.VOZ_ID.tipo === "voz" && t2.vars!.ELEVEN.etiqueta === "Música de fondo" && t2.vars!.ELEVEN.grupo === "Voz y música" && t2.version === 1 && validateFlow(t2) === null);
  eq("…y NO toca lo que escribió la persona: los valores del bot quedan tal cual (el id de voz mal puesto se conserva para marcarlo)", store.bots.find(b => b.id === bot.id)!.vars, { VOZ: ID_DE_VOZ_DEL_DUENO, VOZ_ID: ID_DE_VOZ_DEL_DUENO });

  // ---------------------------------------------------------------- el motor: el id de una voz en la entrada de conexión frena la ejecución
  let n = 0;
  async function mundo(tpl: FlowTemplate, vals: Record<string, string>) {
    const d = path.join(tmp, `entradas-tipos-${++n}`), m = new Map<string, unknown>(), s = new Map<string, string>();
    const c = { globalStorageUri: { fsPath: d }, globalState: { get: (k: string, dd: unknown) => (m.has(k) ? m.get(k) : dd), update: async (k: string, v: unknown) => void m.set(k, v) }, secrets: { get: async (k: string) => s.get(k), store: async (k: string, v: string) => void s.set(k, v), delete: async (k: string) => void s.delete(k) } };
    const st = new Store(c as never); await st.saveTemplates([tpl]);
    const b = await st.addBot({ kind: "robot", name: "Lia", template: { id: tpl.id, version: tpl.version }, vars: vals });
    const runner = new FlowRunner(st, { run: async () => "[]", all: CONEXIONES } as never, out as never, d, undefined, undefined, { autoPoll: false });
    await runner.hooksReady;
    const eventos: RunEvent[] = []; runner.onEvent(e => eventos.push(e));
    return { st, b, runner, eventos, ultima: async (): Promise<RunRecord> => (await st.runs(b.id))[0] };
  }
  const plantilla = T("voz-motor", { VOZ: { tipo: "conexion", clase: "voz", etiqueta: "Voz de la narración", default: "" }, VOZ_ID: { tipo: "voz", de: "VOZ", default: "" }, ELEVEN: { tipo: "conexion", clase: "musica", default: "" } },
    [trig, { id: "a", kind: "logic", title: "anota la voz", op: "set", value: "voz={{vars.VOZ}}|id={{vars.VOZ_ID}}|musica={{vars.ELEVEN}}", saveAs: "x" }]);
  const w = await mundo(plantilla, { VOZ: ID_DE_VOZ_DEL_DUENO, VOZ_ID: ID_DE_VOZ_DEL_DUENO });
  await w.runner.run(w.b.id, { type: "manual" });
  const r = await w.ultima();
  ok("EJECUTAR con el id de una voz en la entrada de conexión: el flujo NO parte (ninguna tarjeta corrió) y el error explica qué corregir", r.ok === false && r.steps.length === 0 && /«Voz de la narración» \(VOZ\)/.test(r.error ?? "") && /parece el id de una voz, no una conexión/.test(r.error ?? "") && /ni se usó otra voz en silencio/.test(r.error ?? ""), JSON.stringify({ ok: r.ok, n: r.steps.length, e: r.error }));
  ok("el evento de fin trae la entrada (el panel abre el del bot en ese campo) y no queda punto de control", w.eventos.some(e => e.type === "run:end" && e.entrada === "VOZ") && (await w.runner.puntos(w.b.id)).length === 0);
  await w.st.updateBot({ id: w.b.id, vars: { VOZ: "Voz OpenAI", VOZ_ID: "alloy" } });
  await w.runner.run(w.b.id, { type: "manual" });
  const r2 = await w.ultima();
  ok("con el NOMBRE de una conexión real el flujo corre y las tarjetas reciben su ID (voz-openai), no el nombre", r2.ok === true && /voz=voz-openai\|id=alloy\|musica=/.test(JSON.stringify(r2.steps.map(s => s.output ?? ""))), JSON.stringify({ ok: r2.ok, e: r2.error, o: r2.steps.map(s => s.output) }));
  await w.st.updateBot({ id: w.b.id, vars: { VOZ: "eleven-personal", VOZ_ID: ID_DE_VOZ_DEL_DUENO, ELEVEN: "eleven-trabajo" } });
  await w.runner.run(w.b.id, { type: "manual" });
  ok("con ids reales (ElevenLabs para la voz y otra para la música) corre normal", (await w.ultima()).ok === true);
  await w.st.updateBot({ id: w.b.id, vars: { VOZ: "claude" } });
  await w.runner.run(w.b.id, { type: "manual" });
  ok("una conexión de otra clase (de texto donde va una de voz) también frena, con el motivo", (await w.ultima()).ok === false && /es una conexión de IA de texto y aquí va una de voz/.test((await w.ultima()).error ?? ""));
  await w.st.updateBot({ id: w.b.id, vars: { VOZ: "", VOZ_ID: "", ELEVEN: "" } });
  await w.runner.run(w.b.id, { type: "manual" });
  ok("todo vacío corre (voz del equipo y música generada): vacío es un valor válido", (await w.ultima()).ok === true);
  w.runner.dispose();

  await enChrome(ok, eq, root, fab);
}

// ================================================================ en Chrome: el panel del bot
async function enChrome(ok: Ok, eq: Eq, root: string, fab: FlowTemplate[]) {
  const dtv = fab.find(t => t.id === "video-diario-tecnologia")!;
  const todos = { schema: "pradera.flow/1", id: "tipos-prueba", name: "Plantilla con todos los tipos", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "n", kind: "notify", title: "n", message: "x" }],
    vars: {
      OBLIG: { etiqueta: "Dato obligatorio", description: "Sin esto no hay flujo", required: true }, TXT: { etiqueta: "Un texto" }, LARGO: { tipo: "texto-largo" }, NUM: { tipo: "numero", default: "38" }, SN: { tipo: "si-no", default: "si" }, OP: { tipo: "opcion", opciones: [{ valor: "api", etiqueta: "Por la API" }, { valor: "nav", etiqueta: "Por el navegador" }], default: "api" },
      CON: { tipo: "conexion", clase: "voz", vacio: "La voz del equipo", etiqueta: "Quién narra", grupo: "Voz y música" }, VOZ: { tipo: "voz", de: "CON", etiqueta: "Qué voz usa", grupo: "Voz y música" }, MUS: { tipo: "conexion", clase: "musica", mismaQue: "CON", vacio: "Música generada por Pradera", grupo: "Voz y música" },
      MOD: { tipo: "modelo", de: "TXT_CON" }, TXT_CON: { tipo: "conexion", clase: "texto", grupo: "Avanzado" }, CTA: { tipo: "cuenta", servicio: "telegram", grupo: "Publicación" }, PG: { tipo: "pagina-meta", grupo: "Publicación" }, PER: { tipo: "perfil-navegador", grupo: "Publicación" }, BD: { tipo: "base-de-datos", grupo: "Avanzado" },
      CAR: { tipo: "carpeta", grupo: "Fuentes" }, ARC: { tipo: "archivo", grupo: "Fuentes" }, URL: { tipo: "url", grupo: "Fuentes" },
    } } as unknown as FlowTemplate;
  const conexiones = [
    { id: "claude", name: "Claude Code", type: "cli", cli: "claude", builtin: true }, { id: "codex", name: "Codex", type: "cli", cli: "codex", builtin: true },
    { id: "eleven-personal", name: "ElevenLabs personal", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", voice: "z3kTTwYbQrmL7ckdGcJi", hasKey: true, voices: [{ id: "qWWAqFomnJ99VwQLREfT", name: "Mateo", idioma: "es", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/mateo.mp3" }, { id: "z3kTTwYbQrmL7ckdGcJi", name: "Lucía", idioma: "es" }] },
    { id: "eleven-trabajo", name: "ElevenLabs del trabajo con un nombre bastante largo para probar el ajuste de línea", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", hasKey: true, voices: [{ id: "AAAAbbbbCCCCddddEEEE", name: "Rodrigo", idioma: "es" }] },
    { id: "voz-openai", name: "Voz OpenAI", type: "cloud", provider: "openai", kind: "voice", voice: "alloy", hasKey: true },
    { id: "ollama", name: "Ollama local", type: "cloud", provider: "openai", ollama: true, model: "qwen2.5", models: [{ id: "qwen2.5", origin: "servicio" }, { id: "llama3.1", origin: "servicio" }] },
  ];
  await conEditor(root, ok, async c => {
    const { page, until } = c;
    const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
    const mensajes = () => ev<Array<Record<string, unknown>>>(`JSON.parse(JSON.stringify(window.__msgs || []))`);
    const ultimaVars = async () => { const l = (await mensajes()).filter(m => m.type === "bot:update").pop() as { bot?: { vars?: Record<string, string> } } | undefined; return l?.bot?.vars; };
    const elegir = async (sel: string, valor: string) => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(valor)}; e.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(300); };
    const escribir = async (sel: string, valor: string) => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(valor)}; e.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(300); };
    const ops = (sel: string) => ev<Array<[string, string]>>(`[...document.querySelector(${JSON.stringify(sel)}).options].map(o => [o.value, o.textContent.trim()])`);
    const texto = (sel: string) => ev<string>(`document.querySelector(${JSON.stringify(sel)})?.textContent?.replace(/\\s+/g, " ").trim() ?? "(no existe)"`);
    const existe = (sel: string) => ev<boolean>(`!!document.querySelector(${JSON.stringify(sel)})`);
    const cuentas = [{ id: "telegram-avisos", name: "Bot de avisos", service: "telegram", fields: {}, secretsSet: { token: true }, ready: true }, { id: "meta-tienda", name: "Tienda", service: "meta", fields: { paginas: JSON.stringify([{ id: "111", name: "Mi tienda" }, { id: "222", name: "Mi taller" }]) }, secretsSet: {}, ready: true }];
    /** Deja la página con las plantillas, conexiones, cuentas, perfiles y bases de esta prueba y el bot «Lia» usando `tplId` con `vars`. */
    const montar = async (tplId: string, vars: Record<string, string>, conns: unknown[] = conexiones) => {
      await ev(`(() => { window.__msgs = []; templates = [${JSON.stringify(dtv)}, ${JSON.stringify(todos)}]; connections = ${JSON.stringify(conns)}; accounts = ${JSON.stringify(cuentas)};
        bots[0].template = { id: ${JSON.stringify(tplId)}, version: 1 }; bots[0].vars = ${JSON.stringify(vars)}; state();
        send({ type: "tools", mcp: [], connections: connections.map(c => ({ ...c, bin: c.cli, found: true })), skills: [], presets: [], accounts, perfiles: ["miapp", "redes"], databases: [{ id: "pradera", name: "Base de Pradera", type: "sqlite", file: "x", builtin: true, ok: true, tables: [] }] }); })()`);
      await sleep(400);
      if (!(await ev<boolean>(`!document.querySelector("#panel").hidden && !!document.querySelector('#panel #pName')?.value.startsWith("Lia")`))) { await until("lista de bots con Lia", () => ev<boolean>(`!!document.querySelector("#rToggle") || !!document.querySelector('#roster [data-open="lia"]')`)); await ev(`document.querySelector("#rToggle")?.getAttribute("aria-expanded") === "false" && document.querySelector("#rToggle").click()`); await until("fila de Lia", () => ev<boolean>(`!!document.querySelector('#roster [data-open="lia"]')`)); await ev(`document.querySelector('#roster [data-open="lia"]').click()`); }
      await until("panel de Lia con sus entradas", () => ev<boolean>(`!document.querySelector("#panel").hidden && document.querySelector("#pName")?.value === "Lia" && !!document.querySelector("#panel [data-entrada]")`)); await sleep(150);
    };
    const tipoEn = (k: string) => ev<string>(`(() => { const r = document.querySelector('#panel [data-entrada="${k}"]'); const c = r?.querySelector("select, input, textarea"); return r ? r.dataset.tipo + ":" + (c ? c.tagName.toLowerCase() : "?") : "(sin fila)"; })()`);

    // ---- la plantilla con todos los tipos, valores vacíos
    await montar("tipos-prueba", {});
    if (process.env.DEPURAR) console.log((await ev<string>(`document.querySelector("#panel").innerHTML`)).slice(0, 3000));
    eq("cada tipo dibuja su control: texto y texto-largo, numero, si-no y opcion", [await tipoEn("TXT"), await tipoEn("LARGO"), await tipoEn("NUM"), await tipoEn("SN"), await tipoEn("OP")], ["texto:input", "texto-largo:textarea", "numero:input", "si-no:select", "opcion:select"]);
    eq("…conexion, voz (sin lista aún: campo), modelo (sin conexión: campo), cuenta, pagina-meta, perfil-navegador, base-de-datos", [await tipoEn("CON"), await tipoEn("VOZ"), await tipoEn("MOD"), await tipoEn("CTA"), await tipoEn("PG"), await tipoEn("PER"), await tipoEn("BD")], ["conexion:select", "voz:input", "modelo:input", "cuenta:select", "pagina-meta:select", "perfil-navegador:select", "base-de-datos:select"]);
    eq("…carpeta y archivo con su botón «Elegir…», y url", [await tipoEn("CAR"), await tipoEn("ARC"), await tipoEn("URL"), await existe('#panel [data-entrada="CAR"] button[data-elegir="CAR"][data-modo="carpeta"]'), await existe('#panel [data-entrada="ARC"] button[data-elegir="ARC"][data-modo="archivo"]')], ["carpeta:input", "archivo:input", "url:input", true, true]);
    eq("la lista de conexión muestra NOMBRES (valor = id) y la opción vacía rotulada «La voz del equipo»", await ops("#ent-CON"), [["", "La voz del equipo"], ["eleven-personal", "ElevenLabs personal"], ["eleven-trabajo", "ElevenLabs del trabajo con un nombre bastante largo para probar el ajuste de línea"], ["voz-openai", "Voz OpenAI"]]);
    eq("la música ofrece solo ElevenLabs y «Música generada por Pradera» como vacío", await ops("#ent-MUS"), [["", "Música generada por Pradera"], ["eleven-personal", "ElevenLabs personal"], ["eleven-trabajo", "ElevenLabs del trabajo con un nombre bastante largo para probar el ajuste de línea"]]);
    eq("cuenta, página de Meta, perfil y base: lo que ya existe en Pradera", [await ops("#ent-CTA"), await ops("#ent-PG"), await ops("#ent-PER"), await ops("#ent-BD")], [[["", "La única de ese servicio"], ["telegram-avisos", "Bot de avisos"]], [["", "La única de la cuenta"], ["111", "Mi tienda"], ["222", "Mi taller"]], [["", "Ninguno"], ["miapp", "miapp"], ["redes", "redes"]], [["", "La de Pradera"], ["pradera", "Base de Pradera"]]]);
    eq("el texto de ayuda de una entrada con etiqueta: el nombre legible arriba y el técnico chico (con «obligatoria»)", [await texto('#panel [data-entrada="OBLIG"] .ilabel'), await texto('#panel [data-entrada="TXT"] .ilabel small')], ["Dato obligatorioOBLIG · obligatoriaSin esto no hay flujo", "TXT"]);

    // ---- guarda el valor justo: el ID, no el nombre
    await elegir("#ent-CON", "eleven-personal");
    eq("elegir una conexión por su NOMBRE guarda su ID en el bot", (await ultimaVars())?.CON, "eleven-personal");
    ok("…y al elegirla, la entrada de voz pasa a ser una lista con las voces de ESA conexión (nombre → id) y «La de la conexión (Lucía)» como vacío",
      JSON.stringify(await ops("#ent-VOZ")) === JSON.stringify([["", "La de la conexión (Lucía)"], ["qWWAqFomnJ99VwQLREfT", "Mateo · es"], ["z3kTTwYbQrmL7ckdGcJi", "Lucía · es"]]), JSON.stringify(await ops("#ent-VOZ")));
    await elegir("#ent-VOZ", "qWWAqFomnJ99VwQLREfT");
    eq("elegir una voz por su nombre guarda el id de la voz", (await ultimaVars())?.VOZ, "qWWAqFomnJ99VwQLREfT");
    ok("la voz con vista previa pública muestra «Oír» (y no sintetiza nada: solo la dirección pública)", await ev<boolean>(`(() => { const b = document.querySelector('#panel [data-entrada="VOZ"] [data-oir]'); return !!b && !b.hidden && /^https:\\/\\/storage\\.googleapis\\.com\\//.test(b.dataset.url); })()`));
    await elegir("#ent-VOZ", "z3kTTwYbQrmL7ckdGcJi");
    ok("…y la voz sin vista previa la oculta", await ev<boolean>(`document.querySelector('#panel [data-entrada="VOZ"] [data-oir]').hidden`));
    await elegir("#ent-CON", "eleven-trabajo");
    ok("la lista de voces CAMBIA al cambiar la conexión (ahora las de la otra cuenta) y la voz de la anterior se conserva con aviso (no se pierde en silencio)", await (async () => {
      const o = await ops("#ent-VOZ"), a = await texto('#panel [data-entrada="VOZ"] .ientrada-aviso');
      return JSON.stringify(o.slice(0, 2)) === JSON.stringify([["", "La de la conexión"], ["AAAAbbbbCCCCddddEEEE", "Rodrigo · es"]]) && o.some(x => x[0] === "z3kTTwYbQrmL7ckdGcJi" && /no está en la lista/.test(x[1])) && /no está entre las voces/.test(a);
    })());
    await elegir("#ent-CON", "");
    eq("la opción vacía borra el valor del bot (vuelve a «La voz del equipo»)", "CON" in ((await ultimaVars()) ?? {}), false);
    // lista cerrada, número, si-no
    await elegir("#ent-OP", "nav"); eq("opcion guarda su valor", (await ultimaVars())?.OP, "nav");
    await elegir("#ent-SN", "no"); eq("si-no guarda «si» o «no»", (await ultimaVars())?.SN, "no");
    await elegir("#ent-CTA", "telegram-avisos"); eq("cuenta guarda el id de la cuenta", (await ultimaVars())?.CTA, "telegram-avisos");
    await elegir("#ent-PG", "222"); eq("página de Meta guarda el id de la página", (await ultimaVars())?.PG, "222");
    await elegir("#ent-PER", "miapp"); eq("perfil de navegador guarda su nombre", (await ultimaVars())?.PER, "miapp");
    await ev(`document.querySelector('#panel [data-entrada="CAR"] [data-elegir]').click()`); await sleep(200);
    ok("«Elegir…» de una carpeta le pide al IDE el diálogo (mensaje entrada:elegir con el bot, la entrada y el modo)", (await mensajes()).some(m => m.type === "entrada:elegir" && m.nombre === "CAR" && m.modo === "carpeta" && m.id === "lia"));
    ok("el panel de pruebas NO tiene errores de página", c.errors.length === 0, c.errors.join(" | "));

    // ---- «Falta:» solo para lo obligatorio
    await montar("tipos-prueba", {});
    ok("OBLIG vacía (required) sale en rojo y la lista dice «Falta: OBLIG»; las opcionales vacías NO", /Falta: OBLIG$/.test(await texto("#panel .inputs > .iwarn")) && await ev<boolean>(`document.querySelector('#panel [data-entrada="OBLIG"]').classList.contains("miss")`) && await ev<boolean>(`[...document.querySelectorAll('#panel [data-entrada]')].filter(r => r.classList.contains("miss")).length === 1`));
    await montar("tipos-prueba", { OBLIG: "listo" });
    ok("con la obligatoria escrita no queda nada en rojo ni «Falta:»", !(await existe("#panel .inputs > .iwarn")) && !(await existe("#panel .irow.miss")));
    ok("las obligatorias van PRIMERO, arriba, sin grupo", await ev<boolean>(`(() => { const f = document.querySelector("#panel .inputs").children; return f[1].classList.contains("igrp-plano") && f[1].querySelector('[data-entrada="OBLIG"]') !== null; })()`));

    // ---- el caso del dueño: «Video diario de tecnología e IA» con el id de voz en la conexión
    await montar("video-diario-tecnologia", { VOZ: "qWWAqFomnJ99VwQLREfT", VOZ_ID: "qWWAqFomnJ99VwQLREfT" });
    const aviso = await texto('#panel [data-entrada="VOZ"] .ientrada-aviso');
    ok("el id de voz puesto en la entrada de CONEXIÓN se marca con la explicación concreta", /Esto parece el id de una voz, no una conexión: elige la conexión aquí y la voz en el campo de abajo/.test(aviso), aviso);
    ok("«Falta: ELEVEN» ya no aparece (ELEVEN es opcional: vacío = música generada por Pradera) y el estado del bot es «Revisa las entradas», no «Falta configurar»", !/Falta:/.test(await texto("#panel .inputs")) && /Revisa: VOZ/.test(await texto("#panel .inputs")) && /Revisa las entradas/.test(await texto("#panel .pill")) && !(await ev<boolean>(`document.querySelector('#panel [data-entrada="ELEVEN"]').classList.contains("miss")`)));
    await ev(`document.querySelector("#pRun").click()`); await sleep(400);
    ok("al EJECUTAR, el panel frena con el mensaje y no manda bot:run", !(await mensajes()).some(m => m.type === "bot:run") && /no tiene una conexión válida: Esto parece el id de una voz/.test(await texto("#log")), await texto("#log"));
    ok("las cuatro grupos del video diario: «Fuentes», «Voz y música», «Publicación» y «Avanzado» (este plegado), con la voz bajo «Voz y música»", await ev<boolean>(`(() => { const g = [...document.querySelectorAll("#panel details.igrp")]; return g.map(x => x.querySelector("summary").firstChild.textContent).join("|") === "Fuentes|Voz y música|Publicación|Avanzado" && g.map(x => x.open).join() === "true,true,true,false" && g[1].querySelector('[data-entrada="VOZ"]') && g[1].querySelector('[data-entrada="ELEVEN"]'); })()`));
    await elegir("#ent-VOZ", "eleven-personal");
    ok("al corregir (elegir la conexión) el aviso desaparece y la lista de voces de la conexión toma el lugar; el id de voz que había se conserva", !(await existe('#panel [data-entrada="VOZ"] .ientrada-aviso')) && (await ops("#ent-VOZ_ID")).some(x => x[0] === "qWWAqFomnJ99VwQLREfT"));
    ok("«Música de fondo»: ofrece «usar la misma» que la voz (una sola conexión ElevenLabs para las dos cosas)", await existe('#panel [data-entrada="ELEVEN"] button[data-usar-misma="ELEVEN"][data-valor="eleven-personal"]'));
    await ev(`document.querySelector('#panel [data-usar-misma="ELEVEN"]').click()`); await sleep(300);
    eq("…y «Usar la misma» guarda el id de esa conexión", (await ultimaVars())?.ELEVEN, "eleven-personal");
    ok("el grupo «Avanzado» se abre y se cierra, y la persona lo recuerda tras un nuevo dibujo", await (async () => {
      await ev(`document.querySelector('#panel details.igrp[data-grupo="avanzado"] summary').click()`); await sleep(200);
      await ev(`bots[0].vars = { ...bots[0].vars, TONO: "x" }; state()`); await sleep(400);
      return ev<boolean>(`document.querySelector('#panel details.igrp[data-grupo="avanzado"]').open`);
    })());

    // ---- un valor de una conexión que ya no existe
    await montar("video-diario-tecnologia", { VOZ: "conexion-que-borre" });
    ok("una conexión borrada se muestra tal cual con «no corresponde a ninguna conexión de voz: elige una de la lista»", /no corresponde a ninguna conexión de voz: elige una de la lista/.test(await texto('#panel [data-entrada="VOZ"] .ientrada-aviso')) && (await ops("#ent-VOZ")).some(x => x[0] === "conexion-que-borre" && /no está en la lista/.test(x[1])));
    // ---- sin conexiones de voz: «Crear conexión»
    await montar("video-diario-tecnologia", {}, conexiones.filter(x => x.id === "claude"));
    ok("sin ninguna conexión de voz el panel lo dice y ofrece «Crear conexión» (lleva a Tools y MCP)", await existe('#panel [data-entrada="VOZ"] [data-crear-conexion]'));
    await ev(`document.querySelector('#panel [data-crear-conexion]').click()`); await sleep(400);
    ok("…que abre el cajón Tools y MCP", await ev<boolean>(`!document.querySelector("#drawer").hidden`));

    // ---- Tools y MCP: el id de la conexión visible y copiable
    await ev(`document.querySelector('#drawer section[data-acc="conexiones-de-ia"] .acc-b')?.getAttribute("aria-expanded") === "false" && document.querySelector('#drawer section[data-acc="conexiones-de-ia"] .acc-b').click()`); await sleep(250);
    await ev(`document.querySelectorAll("#drawer details.conn").forEach(d => (d.open = true))`); await sleep(200);
    ok("cada tarjeta de conexión muestra «id: …» y un botón Copiar", await ev<boolean>(`(() => { const d = document.querySelectorAll("#drawer details.conn"); return d.length >= 1 && [...d].every(x => x.querySelector("code[data-cid]")?.textContent === x.dataset.conn && x.querySelector("button[data-ccopy]")?.dataset.ccopy === x.dataset.conn); })()`));
    await ev(`window.__copiado = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: t => { window.__copiado = t; return Promise.resolve(); } }, configurable: true }); document.querySelector("#drawer button[data-ccopy]").click()`); await sleep(250);
    ok("«Copiar» manda el id al portapapeles", (await ev<string | null>(`window.__copiado`)) !== null && (await ev<string>(`window.__copiado`)) === (await ev<string>(`document.querySelector("#drawer details.conn code[data-cid]").textContent`)));
    await ev(`document.querySelector("#drawer .x")?.click()`); await sleep(200);

    // ---- a 320–900 px sin desplazamiento horizontal
    await montar("tipos-prueba", { OBLIG: "a", CON: "eleven-trabajo", VOZ: "z3kTTwYbQrmL7ckdGcJi", CAR: "C:/una/carpeta/con/un/nombre/muy/largo/que/no/cabe/en/una/linea/de/un/panel/angosto/de/320/pixeles" });
    for (const vw of [320, 420, 560, 900]) {
      await page.setViewport({ width: vw, height: 800 }); await sleep(250);
      const m = await ev<{ sw: number; cw: number; fuera: string[] }>(`(() => { const r = document.querySelector("#panel"), rc = r.getBoundingClientRect(), fuera = []; for (const e of r.querySelectorAll("*")) { const q = e.getBoundingClientRect(); if (!q.width || !q.height || e.closest("svg")) continue; if (q.right > rc.right + 1.5) fuera.push(e.tagName.toLowerCase() + "." + String(e.className).slice(0, 20) + "@" + Math.round(q.right - rc.right)); } return { sw: r.scrollWidth, cw: r.clientWidth, fuera: fuera.slice(0, 6) }; })()`);
      ok(`${vw} px · el panel con TODOS los tipos no se desplaza en horizontal (scrollWidth ${m.sw} ≤ ${m.cw}) y nada se sale (${m.fuera.join(" ") || "—"})`, m.sw <= m.cw + 1 && m.fuera.length === 0, JSON.stringify(m));
    }
    await page.setViewport({ width: 1400, height: 900 });
  });
}
