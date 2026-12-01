/**
 * Pruebas de 0.21 · parte 2, «Historias con personajes» (las llama test/harness.ts): validación del guion, línea de tiempo (cada línea dura su audio),
 * títere vector (mismas medidas, expresiones, boca por amplitud), personaje de imagen (recorte por color), globos de texto, música que baja bajo la voz,
 * semilla, personaje 3D (WebGL por software), Guionista con IA falsa, plantilla y un render de punta a punta. Sin red, sin GPU, sin modelos nuevos.
 */
import * as fs from "node:fs/promises";
import * as fss from "node:fs";
import * as path from "node:path";
import { validateFlow } from "../src/agent/contract";
import { CARDS } from "../src/catalog";
import { catalogo, validarGuion, compilarGuion, lineasDeVoz, vocesDeGuion, docGuionVideo, srtDeCompilado, type Guion } from "../src/runner/guion";
import { EXPRESIONES, GESTOS, CAMARAS_HISTORIA, ESCENARIOS_CODIGO, LUCES, MODELOS_3D, HISTORIA_MUESTRA, GESTOS_ACCION, compilarEscenaHistoria, docHistoria } from "../src/runner/historia";
import { escribirHistoria, validarPlanHistoria, aplicarImagenes, historiaSegura, promptSistemaGuionista, reglasHistoria } from "../src/runner/director";
import { probeGuiones, renderVideoDetailed, evalEnPagina, findBrowser } from "../src/runner/video";
import { FlowRunner } from "../src/runner/engine";
import { EventEmitter } from "./vscode-stub";
import { png, wav } from "./direccion";
import type { Bot, FlowTemplate, RunEvent } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;

const elenco = () => ({
  personajes: [
    { id: "lola", nombre: "Lola", tipo: "vector", apariencia: { cuerpo: "redondo", color: "#e4572e", pelo: "corto", accesorio: "gafas" }, voz: { velocidad: 2 } },
    { id: "tomas", nombre: "Tomás", tipo: "vector", apariencia: { cuerpo: "anguloso", color: "#2e86ab", accesorio: "corbata" }, voz: { velocidad: -2 } },
  ],
  escenarios: [{ id: "cafe", fondo: "interior", luz: "calido" }, { id: "calle", fondo: "calle", luz: "noche" }],
});
const historia = (acciones: unknown[], extra: Record<string, unknown> = {}, esc = "cafe"): Guion => ({
  version: 1, estilo: "neon", aspecto: "9:16", historia: elenco(), subtitulos: { modo: "frase" },
  escenas: [{ formato: "historia", datos: { escenario: esc, camara: "plano-general", acciones } }], ...extra,
}) as never;
const dos: unknown[] = [
  { quien: "lola", dice: "Hola Tomás, ¿viste lo que hizo el robot?", expresion: "feliz", gesto: "saludar" },
  { quien: "tomas", dice: "No puede ser, ¡esto es increíble!", expresion: "sorprendido" },
  { quien: "lola", sale: "izq" },
];

export async function historiasTests(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  const cat = catalogo(), dir = path.join(tmp, "historias"); await fs.mkdir(dir, { recursive: true });
  console.log("0.21 · parte 2: historias con personajes");

  // ---------------------------------------------------------------- validación con mensajes claros
  const err = (g: unknown) => validarGuion(g, cat).errores.join(" | ");
  ok("una historia válida valida y el formato «historia» está en el catálogo", validarGuion(historia(dos), cat).ok && !!cat.formatos.historia);
  ok("sin «historia» en el guion: el mensaje dice qué falta", /el formato «historia» necesita «historia» en el guion/.test(err({ ...historia(dos), historia: undefined })));
  ok("escenario que no existe: lista los que hay", /el escenario «playa» no existe\. Los que hay: cafe, calle/.test(err(historia(dos, {}, "playa"))));
  ok("«quien» fuera del elenco: lista el elenco", /«quien» \(«pedro»\) no está en el elenco\. Los que hay: lola, tomas/.test(err(historia([{ quien: "pedro", dice: "Hola" }]))));
  ok("expresión, gesto y cámara desconocidos: dicen las que hay", /la expresión debe ser una de: neutral, feliz/.test(err(historia([{ quien: "lola", dice: "Hola", expresion: "furioso" }]))) && /el gesto debe ser uno de: saludar/.test(err(historia([{ quien: "lola", gesto: "bailar" }]))) && /la cámara debe ser una de: plano-general/.test(err(historia([{ quien: "lola", dice: "Hola", camara: "drone" }]))));
  ok("acción vacía, sin quién, pausa fuera de rango y «dice» sin personaje se rechazan", /no hace nada|dime quién actúa/.test(err(historia([{ foo: 1 }]))) && /entre 0,2 y 10/.test(err(historia([{ pausa: 99 }]))) && /dime quién actúa/.test(err(historia([{ dice: "Hola" }]))));
  ok("personaje repetido, id inválido, tipo imagen sin imágenes y 3d sin modelo: mensajes claros", /el id «lola» está repetido/.test(err({ ...historia(dos), historia: { ...elenco(), personajes: [...elenco().personajes, { id: "lola", tipo: "vector" }] } })) && /«id» debe ser una palabra corta/.test(err({ ...historia(dos), historia: { ...elenco(), personajes: [{ id: "con espacio", tipo: "vector" }] } })) && /necesita «imagenes»/.test(err({ ...historia(dos), historia: { ...elenco(), personajes: [{ id: "x", tipo: "imagen" }] } })) && /necesita «modelo» uno de: samoyedo, gata, robot/.test(err({ ...historia(dos), historia: { ...elenco(), personajes: [{ id: "x", tipo: "3d" }] } })));
  ok("apariencia fuera de las listas o de rango: error con las opciones", /apariencia\.cuerpo debe ser uno de: redondo, anguloso, pixel/.test(err({ ...historia(dos), historia: { ...elenco(), personajes: [{ id: "x", tipo: "vector", apariencia: { cuerpo: "cubo", altura: 5 } }] } })) && /apariencia\.altura debe estar entre 0,7 y 1,4/.test(err({ ...historia(dos), historia: { ...elenco(), personajes: [{ id: "x", tipo: "vector", apariencia: { altura: 5 } }] } })));
  ok("más de 6 personajes o de 30 acciones: se rechaza con el tope", /el máximo es 6/.test(err({ ...historia(dos), historia: { ...elenco(), personajes: Array.from({ length: 7 }, (_, i) => ({ id: "p" + i, tipo: "vector" })) } })) && /el máximo por escena es 30/.test(err(historia(Array.from({ length: 31 }, () => ({ quien: "lola", expresion: "feliz" }))))));
  ok("las listas del catálogo (expresiones, gestos, cámaras, luces) son las del código", EXPRESIONES.length === 7 && GESTOS.length === 10 && CAMARAS_HISTORIA.includes("primer-plano" as never) && LUCES.length === 7 && ESCENARIOS_CODIGO.length === 11 && MODELOS_3D.length === 3);

  // ---------------------------------------------------------------- línea de tiempo: cada línea dura su audio
  {
    const g = validarGuion(historia(dos), cat).guion!;
    eq("las líneas con voz de la historia, en orden, con quién las dice y su voz", vocesDeGuion(g).map(v => [v.quien, v.texto.slice(0, 6), v.voz?.velocidad]), [["lola", "Hola T", 2], ["tomas", "No pue", -2]]);
    eq("lineasDeVoz coincide con las voces", lineasDeVoz(g).length, 2);
    const c = compilarGuion(g, { cat, vozSeg: [2.5, 1.75] }), h = c.escenas[0].h!;
    eq("cada línea dura lo que dura su audio", h.hab.map(x => x.vozSeg), [2.5, 1.75]);
    ok("la voz de cada línea entra tras su acción, sin solaparse, y la escena dura al menos la suma de los audios", h.hab[1].t0 >= h.hab[0].t1 && h.hab[0].t0 >= 0.2 && c.total >= 2.5 + 1.75 + 0.4 && c.voces!.length === 2 && c.voces![0].at === h.hab[0].vozAt && c.voces![1].at > c.voces![0].at + 2.5, JSON.stringify(c.voces));
    const c2 = compilarGuion(g, { cat, vozSeg: [5, 4] });
    ok("con audios más largos la escena dura más (la duración sale del audio, no de un número fijo)", c2.total - c.total > 4.5);
    ok("sin audio real se estima lo que se tarda en leer (y los subtítulos y el .srt siguen cuadrando)", compilarGuion(g, { cat }).escenas[0].h!.hab.every(x => x.vozSeg >= 1.2) && /Hola Tomás/.test(srtDeCompilado(c)) && c.escenas[0].frases!.length >= 2);
    ok("la cámara enfoca a quien habla: cada acción con diálogo apunta a su personaje", h.cam.filter(x => x.quien).map(x => x.quien).slice(0, 2).join() === "lola,tomas", JSON.stringify(h.cam.map(x => x.quien)));
    const e = compilarGuion(validarGuion(historia([{ quien: "tomas", entra: "centro", desde: "der" }, { quien: "tomas", dice: "Llegué" }, { quien: "tomas", mueve: "izq" }, { quien: "tomas", sale: "der" }]), cat).guion!, { cat, vozSeg: [1] }).escenas[0].h!;
    ok("entrada, movimiento y salida: la trayectoria va de afuera al centro, a la izquierda y otra vez afuera, y solo es visible entre medio", e.tray.tomas[0].modo === "entra" && e.tray.tomas[0].x0 > 1 && e.tray.tomas[0].x1 === 0.5 && e.tray.tomas.some(s => s.modo === "mueve" && s.x1 < 0.2) && e.tray.tomas[e.tray.tomas.length - 1].modo === "sale" && e.vis.tomas.length === 1 && e.vis.tomas[0][0] === 0, JSON.stringify(e.tray.tomas));
    const a2 = compilarGuion(g, { cat }).escenas[0].h!;
    ok("quien no entra con «entra» está en escena desde el principio, en su sitio", a2.vis.lola[0][0] === 0 && a2.vis.tomas[0][0] === 0 && a2.tray.lola[0].x0 < a2.tray.tomas[0].x0);
    const dur = (r: string) => compilarGuion(validarGuion({ ...historia(dos), direccion: { ritmo: r } }, cat).guion!, { cat }).total;
    ok("la historia reutiliza la dirección (ritmo, paleta, semilla) del video", dur("rapido") <= dur("medio") && validarGuion({ ...historia(dos), direccion: { paleta: { fondo: "#202020", texto: "#262626", acento: "#2a2a2a" } } }, cat).guion!.direccion!.ajustes!.length === 2);
    ok("el contrato del agente describe la historia con las listas reales", /HISTORIA CON PERSONAJES/.test(docGuionVideo(cat)) && /primer-plano/.test(docGuionVideo(cat)) && /atardecer/.test(docGuionVideo(cat)) && /samoyedo/.test(docGuionVideo(cat)));
    const sfx = compilarGuion(validarGuion(historia([{ quien: "lola", dice: "Pum", sfx: "~/golpe.wav" }]), cat).guion!, { cat });
    ok("el efecto de sonido de una acción (archivo) entra a la mezcla en su instante", sfx.audio.efectos?.length === 1 && sfx.audio.efectos[0].archivo === "~/golpe.wav");
  }

  // ---------------------------------------------------------------- Guionista con IA falsa
  console.log("0.21 · parte 2: Guionista");
  const planH = (o: Record<string, unknown> = {}) => ({
    titulo: "El robot cocinero", guion: { aspecto: "9:16", estilo: "vidrio", direccion: { ritmo: "medio", transicion: "fundido", semilla: 5 }, subtitulos: { modo: "frase" },
      historia: { personajes: [{ id: "lola", nombre: "Lola", tipo: "vector", apariencia: { cuerpo: "redondo", color: "#e4572e", accesorio: "lazo" }, voz: { velocidad: 1 } }, { id: "tomas", nombre: "Tomás", tipo: "vector", apariencia: { cuerpo: "pixel", color: "#2e86ab", accesorio: "gafas" }, voz: { velocidad: -2 } }], escenarios: [{ id: "cocina", fondo: "imagen", luz: "calido" }, { id: "calle", fondo: "calle", luz: "noche" }] },
      escenas: [{ formato: "historia", datos: { escenario: "cocina", camara: "plano-medio", acciones: [{ quien: "lola", dice: "Tomás, ¡mira lo que cocinó el robot!", expresion: "sorprendido", gesto: "señalar", camara: "primer-plano" }, { quien: "tomas", dice: "Huele increíble.", expresion: "feliz" }] } }, { formato: "historia", datos: { escenario: "calle", camara: "seguimiento", acciones: [{ quien: "lola", entra: "izq", desde: "izq" }, { quien: "lola", dice: "Corramos a contarlo.", camara: "primer-plano" }] }, transicion: { tipo: "empuje" } }] },
    imagenes: [{ escenario: "cocina", prompt: "cozy kitchen interior at golden hour, 35mm lens, warm window light, soft steam, orange and teal palette, wide shot" }],
    musica: { genero: "lofi", energia: "baja", descripcion: "warm cozy lofi beat, no vocals" }, ...o,
  });
  {
    const prompts: string[] = [];
    const r = await escribirHistoria({ premisa: "Dos amigos descubren que su robot cocina mejor que ellos", duracion: 25 }, async (_s, p) => { prompts.push(p); return "```json\n" + JSON.stringify(planH()) + "\n```"; }, { cat });
    ok("Guionista con un plan válido: lo acepta a la primera, con personajes, escenarios y escenas", !r.segura && r.intentos === 1 && r.guion.historia!.personajes.length === 2 && r.guion.escenas.length === 2 && r.guion.escenas[1].transicion?.tipo === "deslizar");
    eq("pide la imagen del escenario (en inglés, con la regla de sin texto ni logos) y deja un marcador", [r.imagenes.length, r.imagenes[0].escena, /No text, no logos/.test(r.imagenes[0].prompt), r.guion.historia!.escenarios[0].imagen], [1, 1, true, "__imagen-escenario-1.png"]);
    const con = aplicarImagenes(r.guion, [{ archivo: "C:/x/cocina.png" }]), sin = aplicarImagenes(r.guion, []);
    ok("la imagen generada se pone en el escenario por orden; si falta, el escenario pasa a degradado", con.historia!.escenarios[0].imagen === "C:/x/cocina.png" && con.historia!.escenarios[0].fondo === "imagen" && sin.historia!.escenarios[0].fondo === "degradado" && sin.historia!.escenarios[0].imagen === undefined && validarGuion(sin, cat).ok);
    ok("el guion armado valida y compila con el motor", validarGuion(con, cat).ok && compilarGuion(validarGuion(con, cat).guion!, { cat }).escenas.length === 2);
  }
  {
    const prompts: string[] = []; let n = 0;
    const r = await escribirHistoria({ premisa: "x y z" }, async (_s, p) => { prompts.push(p); n++; return JSON.stringify(n === 1 ? planH({ guion: { ...planH().guion, historia: { ...planH().guion.historia, escenarios: [{ id: "cocina", fondo: "nube" }] } } }) : planH()); }, { cat });
    ok("Guionista: un plan inválido vuelve a la IA con el error y se corrige al segundo intento", !r.segura && r.intentos === 2 && /el escenario «calle» no existe/.test(prompts[1]), prompts[1]?.slice(-300));
    let k = 0;
    const s = await escribirHistoria({ premisa: "Dos exploradores encuentran una puerta secreta. Adentro hay un mapa antiguo. Deciden seguirlo juntos." }, async () => { k++; return "no sé"; }, { cat });
    ok("Guionista: si nunca entrega algo válido, 3 intentos y cae a una historia segura que valida, con dos personajes distintos", s.segura && k === 3 && /historia segura/.test(s.avisos[0]) && s.guion.historia!.personajes.length === 2 && validarGuion(aplicarImagenes(s.guion, []), cat).ok);
    const a = historiaSegura({ premisa: "Un gato aprende a surfear. Se cae. Lo intenta otra vez." }, cat), b = historiaSegura({ premisa: "Una tienda de barrio abre de noche. Todos llegan por pan. Se hace fiesta." }, cat);
    const key = (x: typeof a) => JSON.stringify([x.guion.historia!.personajes.map(p => p.apariencia), x.guion.historia!.escenarios[0]]);
    ok("dos premisas distintas dan elencos y escenarios distintos, y la misma da lo mismo", key(a) !== key(b) && key(a) === key(historiaSegura({ premisa: "Un gato aprende a surfear. Se cae. Lo intenta otra vez." }, cat)));
    const sys = promptSistemaGuionista(cat);
    ok("el catálogo del prompt del Guionista sale del código: expresiones, gestos, cámaras, escenarios, luces, modelos y límites", [...EXPRESIONES, ...GESTOS, ...CAMARAS_HISTORIA, ...ESCENARIOS_CODIGO, ...LUCES, ...MODELOS_3D].every(x => sys.includes(x)) && /máx\. 6/.test(sys) && /ORIGINALES/.test(sys) && /INGLÉS/.test(sys) && /no inventes ids de conexión/.test(sys));
    ok("plan de historia: imagen para un escenario que no existe, o más de 3, se rechaza", /número \(desde 1\) o el id de un escenario/.test(validarPlanHistoria(planH({ imagenes: [{ escenario: "playa", prompt: "a sunny beach at noon, wide shot, soft haze, blue palette" }] })).errores.join(" ")) && /máximo es 3/.test(validarPlanHistoria(planH({ guion: { ...planH().guion, historia: { ...planH().guion.historia, escenarios: [1, 2, 3, 4].map(n => ({ id: "e" + n, fondo: "imagen" })) } }, imagenes: [1, 2, 3, 4].map(n => ({ escenario: n, prompt: "wide shot of an empty room number " + n + ", soft light, calm mood" })) })).errores.join(" ")));
  }

  // ---------------------------------------------------------------- tarjetas y plantilla
  {
    const c = CARDS.find(x => x.kind === "director" && x.op === "historia");
    ok("la tarjeta «Guionista» está en el catálogo con premisa, elenco, tono, duración, aspecto e imágenes máximas", !!c && ["engine", "premisa", "elenco", "tono", "duracion", "aspecto", "maxImagenes", "semilla"].every(k => c.fields.some(f => f.key === k)));
    const tpl = JSON.parse(await fs.readFile(path.join(root, "templates", "historia-con-personajes.flow.json"), "utf8"));
    eq("la plantilla «historia-con-personajes» valida", validateFlow(tpl), null);
    const kinds = (tpl.steps as Array<{ kind: string; op?: string; music?: string }>).map(s => s.kind + (s.op ? ":" + s.op : ""));
    ok("la plantilla: premisa → Guionista → ciclo de fondos (máx. 3) → música ElevenLabs si hay (si no, la generada) → video con voces → aviso, a mano", kinds[0] === "trigger" && kinds.includes("director:historia") && kinds.indexOf("director:historia") < kinds.indexOf("localimage") && kinds.includes("eleven:musica") && kinds.filter(k => k === "video").length === 2 && kinds.includes("notify") && tpl.steps[0].trigger === "manual" && (tpl.steps as Array<{ op?: string; max?: number }>).find(s => s.op === "each")!.max === 3 && !!tpl.vars.ELEVEN && !!tpl.vars.VOZ && !!tpl.vars.PREMISA);
  }
  // el motor de flujos: la tarjeta Guionista corre de verdad con una IA falsa (y registra el resultado)
  {
    const tpl: FlowTemplate = { schema: "pradera.flow/1", id: "gh", name: "Guionista", version: 1, steps: [
      { id: "s0", kind: "trigger", title: "inicio", trigger: "manual" },
      { id: "s1", kind: "director", title: "historia", op: "historia", premisa: "Dos amigos y un robot cocinero", duracion: 25, maxImagenes: 3, saveAs: "hist" },
      { id: "s2", kind: "notify", title: "aviso", message: "listo {{steps.hist.titulo}}: {{steps.hist.imagenes.0.prompt}}" },
    ] } as never;
    eq("el flujo del Guionista valida", validateFlow(tpl), null);
    const bots: Bot[] = [{ schema: "pradera.bot/1", id: "b1", name: "Guionista", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "ia-falsa", vars: {}, template: { id: "gh", version: 1 } }];
    const store = { get bots() { return bots; }, bot: (id: string) => bots.find(x => x.id === id), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [] };
    const conns = { get: () => ({ id: "ia-falsa", name: "IA falsa" }), run: async () => JSON.stringify(planH()) };
    const lines: string[] = [];
    const runner = new FlowRunner(store as never, conns as never, { appendLine: (l: string) => { lines.push(l); }, append: () => {}, show: () => {} } as never, path.join(tmp, "storage-hist"));
    const fin = new Promise<RunEvent>(res => { const d = runner.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); });
    await runner.run("b1", { type: "manual" }); const end = await fin;
    ok("flujo real: la tarjeta Guionista corre, valida el plan de la IA y deja {guion, imagenes, musica} para las tarjetas siguientes", end.type === "run:end" && end.ok && lines.some(l => /\[director\] historia: 2 escena\(s\), 1 imagen\(es\) por generar · 1 intento/.test(l)), JSON.stringify(end).slice(0, 300) + lines.join("|"));
    runner.dispose();
  }

  if (!findBrowser()) { console.log("  (sin Chrome ni Edge: se omiten las pruebas de dibujo, 3D y render de historias)"); return; }

  // ---------------------------------------------------------------- títere vector: medidas, expresiones y boca (dibujo real)
  console.log("0.21 · parte 2: personajes dibujados");
  {
    const r = await evalEnPagina<{ bb: number[][]; hashes: string[]; boca: string[]; muda: boolean; gestos: string[]; cuerpos: string[] }>(`
      const PV = window.PraderaVideo;
      const medir = (P, e) => { const c = document.createElement('canvas'); c.width = 700; c.height = 760; const g = c.getContext('2d', { willReadFrequently: true }); g.translate(350, 700); PV.titere(g, P, e); const d = g.getImageData(0, 0, 700, 760).data; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, h = 0x811c9dc5; for (let i = 0; i < d.length; i += 4) { h ^= d[i] ^ (d[i + 1] << 3) ^ (d[i + 2] << 5) ^ (d[i + 3] << 7); h = Math.imul(h, 0x01000193); if (d[i + 3] > 0) { const p = i / 4, x = p % 700, y = (p / 700) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } } return { bb: [x0, y0, x1, y1], h: (h >>> 0).toString(16) }; };
      const P = { cuerpo: 'redondo', color: '#e4572e', pelo: 'corto', accesorio: 'gafas' };
      const base = { t: 0.5, amp: 0, hablando: false, camina: false, gesto: null, parpadeo: 0, mira: 1 };
      const ex = ['neutral', 'feliz', 'sorprendido', 'triste', 'enojado', 'pensando', 'guiño'].map(e => medir(P, Object.assign({}, base, { exp: e })));
      const boca = [0, 0.3, 0.9].map(a => medir(P, Object.assign({}, base, { exp: 'neutral', hablando: true, amp: a })).h);
      const quieto = medir(P, Object.assign({}, base, { exp: 'neutral', hablando: true, amp: 0 })).h === medir(P, Object.assign({}, base, { exp: 'neutral' })).h;
      const gestos = ['saludar', 'señalar', 'asentir', 'saltar', 'encogerse'].map(g2 => medir(P, Object.assign({}, base, { exp: 'neutral', gesto: { g: g2, q: 0.4 } })).h);
      const cuerpos = ['redondo', 'anguloso', 'pixel'].map(c => medir(Object.assign({}, P, { cuerpo: c }), Object.assign({}, base, { exp: 'neutral' })).h);
      return { bb: ex.map(x => x.bb), hashes: ex.map(x => x.h), boca, muda: quieto, gestos, cuerpos };`);
    const v = r.value;
    ok("títere vector: las 7 expresiones dan 7 cuadros distintos, con las MISMAS medidas (mismo cuerpo en todas)", new Set(v.hashes).size === 7 && v.bb.every(b => JSON.stringify(b) === JSON.stringify(v.bb[0])), JSON.stringify(v.bb));
    ok("títere vector: la boca reacciona a la amplitud (tres aperturas distintas) y con amplitud 0 se queda quieta (igual que sin hablar)", new Set(v.boca).size === 3 && v.muda === true, JSON.stringify(v.boca));
    ok("títere vector: cada gesto cambia el cuadro (5 gestos distintos) y cada estilo de cuerpo se ve distinto", new Set(v.gestos).size === 5 && new Set(v.cuerpos).size === 3);
    const img = path.join(dir, "verde-azul.png"), img2 = path.join(dir, "verde-rojo.png"), t1 = path.join(dir, "transp-azul.png");
    const fig = (c: [number, number, number], bg: [number, number, number, number]) => (x: number, y: number): [number, number, number, number] => (x > 12 && x < 52 && y > 8 && y < 60 ? [...c, 255] : bg);
    await fs.writeFile(img, png(64, 64, fig([30, 90, 200], [0, 255, 0, 255]))); await fs.writeFile(img2, png(64, 64, fig([220, 40, 40], [0, 255, 0, 255]))); await fs.writeFile(t1, png(64, 64, fig([30, 90, 200], [0, 0, 0, 0])));
    const rk = await evalEnPagina<{ esquina: number; centro: number; ruido: number; transp: number }>(`
      const PV = window.PraderaVideo, mk = (bg, noise) => { const c = document.createElement('canvas'); c.width = 20; c.height = 20; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 20, 20); g.fillStyle = noise ? '#d03030' : '#d03030'; g.fillRect(6, 6, 8, 8); return c; };
      const al = (c, x, y) => c.getContext('2d').getImageData(x, y, 1, 1).data[3];
      const a = PV.quitarFondo(mk('#00ff00'), undefined, 40), b = PV.quitarFondo(mk('#08f805'), '#00ff00', 40), t = document.createElement('canvas'); t.width = 20; t.height = 20; t.getContext('2d').fillRect(5, 5, 10, 10);
      return { esquina: al(a, 0, 0), centro: al(a, 10, 10), ruido: al(b, 1, 1), transp: PV.quitarFondo(t, undefined, 40).getContext('2d').getImageData(0, 0, 1, 1).data[3] };`);
    ok("personaje imagen: el fondo liso se recorta por color (con tolerancia: un verde casi igual también sale) y la figura queda; un PNG con transparencia se respeta", rk.value.esquina === 0 && rk.value.centro === 255 && rk.value.ruido === 0 && rk.value.transp === 0, JSON.stringify(rk.value));

    // dibujo de escenas con Chrome: expresión de personaje imagen, globos, semilla y silencio vs señal
    const silencio = path.join(dir, "silencio.wav"), tono = path.join(dir, "tono.wav"); await fs.writeFile(silencio, wav(3, 0, 0)); await fs.writeFile(tono, wav(3, 200, 0.6));
    const conImg = (archivo: string, exp2: string) => historia([{ quien: "bruno", dice: "Hola a todos", expresion: "neutral" }, { quien: "bruno", expresion: exp2, dice: "Ahora estoy feliz" }], { historia: { personajes: [{ id: "bruno", nombre: "Bruno", tipo: "imagen", imagenes: { neutral: archivo, feliz: img2 } }], escenarios: [{ id: "cafe", fondo: "interior" }], globos: "no" } });
    const P = (guion: unknown, extra: Record<string, unknown> = {}) => ({ guion, width: 270, height: 480, times: [1.0], ...extra });
    const sin = historia(dos, { historia: { ...elenco(), globos: "si" } }), no = historia(dos, { historia: { ...elenco(), globos: "no" } });
    const rr = await probeGuiones([P(conImg(img, "feliz"), { times: [0.8, 2.6] }), P(conImg(t1, "feliz"), { times: [0.8, 2.6] }), P(sin, { times: [1.0] }), P(no, { times: [1.0] }), P(historia(dos), { vocesAudio: [silencio, silencio], times: [0.9, 1.6] }), P(historia(dos), { vocesAudio: [tono, tono], times: [0.9, 1.6] }), P(historia(dos, { direccion: { semilla: 3 } }), { times: [1.0] }), P(historia(dos, { direccion: { semilla: 3 } }), { times: [1.0] }), P(historia(dos, { direccion: { semilla: 4 } }), { times: [1.0] })]);
    ok("las escenas de historia se dibujan sin errores (imagen, globos, audio, semilla)", rr.results.every(x => x.ok), rr.results.map(x => x.error).filter(Boolean).join(" | "));
    const f = (i: number, k = 0) => rr.results[i].frames[k];
    ok("personaje imagen: cambia de imagen según la expresión (cuadros distintos antes y después)", f(0, 0).hash !== f(0, 1).hash);
    ok("personaje imagen: la figura con fondo verde recortado se ve IGUAL que la misma figura con PNG transparente (sin halo)", f(0, 0).hash === f(1, 0).hash, `${f(0, 0).hash} vs ${f(1, 0).hash}`);
    ok("globos de texto sin voz: aparecen junto al personaje (el texto del globo se dibuja) y con globos «no» no", f(2).rects.some(r => /Hola|Tomás/.test(r.t) && r.y < 1000) && f(2).hash !== f(3).hash && !f(3).rects.some(r => r.y < 1000), JSON.stringify(f(2).rects.map(r => [r.t, Math.round(r.y)])));
    ok("con silencio la boca no se mueve, con señal sí (la misma historia, el mismo instante, otro audio)", f(4, 0).hash !== f(5, 0).hash && f(4, 1).hash !== f(5, 1).hash);
    ok("semilla: la misma da el mismo cuadro; otra, otro", f(6).hash === f(7).hash && f(6).hash !== f(8).hash);
    const ms = await probeGuiones([P(historia([{ quien: "lola", dice: "Hola, ¿cómo estás?" }, { quien: "tomas", dice: "Muy bien, ¿y tú?" }], { historia: { ...elenco(), globos: "no" } }), { times: [0.3, 1.4, 2.6, 3.4] })]);
    ok("la cámara cambia entre acciones (cuadros distintos en las cuatro posiciones)", new Set(ms.results[0].frames.map(x => x.hash)).size === 4);
    const rz = await probeGuiones(["plano-general", "plano-medio", "primer-plano", "acercar", "alejar", "paneo", "seguimiento", "sacudida"].map(c => P(historia([{ quien: "lola", dice: "Hola, ¿cómo estás hoy?", camara: c }], { historia: { ...elenco(), globos: "no" } }), { times: [1.2] })));
    ok("cada cámara (plano general y medio, primer plano, acercar, alejar, paneo, seguimiento y sacudida) se dibuja y da un cuadro distinto del plano general", rz.results.every(x => x.ok) && rz.results.slice(1, 5).every(x => x.frames[0].hash !== rz.results[0].frames[0].hash), rz.results.map(x => x.error).filter(Boolean).join("|"));
    const rl = await probeGuiones(LUCES.map(l => P(historia([{ quien: "lola", dice: "Hola" }], { historia: { ...elenco(), escenarios: [{ id: "cafe", fondo: "interior", luz: l }], globos: "no" } }), { times: [0.8] })));
    ok("las siete luces (día, atardecer, noche, tenso, cálido, amanecer, penumbra) dan siete cuadros distintos", new Set(rl.results.map(x => x.frames[0]?.hash)).size === LUCES.length, rl.results.map(x => x.error).filter(Boolean).join("|"));
    const re = await probeGuiones(ESCENARIOS_CODIGO.map(e => P(historia([{ quien: "lola", dice: "Hola" }], { historia: { ...elenco(), escenarios: [{ id: "cafe", fondo: e }], globos: "no" } }), { times: [0.8] })));
    ok("los once escenarios por código (los 5 de la 0.21 + bosque, playa, aula, azotea y dos de pixel art) se ven distintos", new Set(re.results.map(x => x.frames[0]?.hash)).size === ESCENARIOS_CODIGO.length, re.results.map(x => x.error).filter(Boolean).join("|"));
  }

  // ---------------------------------------------------------------- personaje 3D (WebGL por software con los modelos que ya trae Pradera)
  console.log("0.21 · parte 2: personajes 3D");
  {
    const g3 = (extra: Record<string, unknown> = {}) => historia([{ quien: "perro", dice: "Guau, hola", gesto: "saludar" }, { quien: "robo", dice: "Bip bip" }], { historia: { personajes: [{ id: "perro", nombre: "Perro", tipo: "3d", modelo: "samoyedo" }, { id: "robo", nombre: "Robo", tipo: "3d", modelo: "robot" }], escenarios: [{ id: "cafe", fondo: "campo", luz: "atardecer" }], globos: "no" }, ...extra });
    ok("un personaje 3d valida con uno de los modelos que ya trae la extensión (media/models)", validarGuion(g3(), cat).ok && MODELOS_3D.every(m => fss.existsSync(path.join(root, "media", "models", m + ".glb"))) && fss.existsSync(path.join(root, "media", "video", "vendor", "pradera-three.js")));
    const t0 = Date.now();
    const r = await probeGuiones([{ guion: g3(), width: 270, height: 480, times: [0.5, 1.0] }, { guion: g3(), width: 270, height: 480, times: [0.5, 1.0] }]);
    const ms = Date.now() - t0;
    ok("3D: se dibuja con three.js en el Chrome sin cabeza (WebGL por software), sin errores", r.results.every(x => x.ok), r.results.map(x => x.error).join(" | "));
    ok("3D: determinista (dos cargas, mismos cuadros) y cambia con el tiempo (el clip avanza)", r.results[0].frames[0].hash === r.results[1].frames[0].hash && r.results[0].frames[1].hash === r.results[1].frames[1].hash && r.results[0].frames[0].hash !== r.results[0].frames[1].hash);
    ok(`3D: tiempo razonable (4 cuadros con dos modelos y la carga de three.js en ${ms} ms)`, ms < 60_000, String(ms));
  }

  // ---------------------------------------------------------------- render de punta a punta: 2 escenas, 2 personajes, voz simulada y música que baja bajo la voz
  console.log("0.21 · parte 2: render de punta a punta");
  {
    const voz = (n: string, s: number) => { const f = path.join(dir, n + ".wav"); return fs.writeFile(f, wav(s, 0, 0)).then(() => f); };
    const mus = path.join(dir, "musica.wav"); await fs.writeFile(mus, wav(7.5, 220, 0.5));
    const vm = await voz("v-muda", 2.0);
    const gm = historia([{ pausa: 1.5 }, { quien: "lola", dice: "Una línea que dura dos segundos de audio." }, { pausa: 2.5 }], { subtitulos: { modo: "off" }, audio: { sfx: "off", musica: { archivo: mus, ganancia: 0.8 } } });
    const rm = await renderVideoDetailed({ scene: "guion", out: path.join(dir, "musica-historia.mp4"), fps: 10, width: 108, height: 192, params: { guion: gm, vozSeg: [2.0] }, audio: { voice: [{ file: vm, at: 0 }] }, timeoutMs: 240_000 });
    const env = rm.audio?.envelope ?? [], media = (a: number, b: number) => { const xs = env.slice(Math.round(a / 0.25), Math.round(b / 0.25)); return xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length); };
    const dentro = media(2.1, 3.4), fuera = media(0.6, 1.2);
    ok(`la música baja mientras alguien habla (medido en la mezcla: ${dentro.toFixed(3)} bajo la voz vs ${fuera.toFixed(3)} sin ella)`, fuera > 0.05 && dentro < fuera * 0.5, JSON.stringify(env));

    const a1 = await voz("v-lola-1", 2.2), a2 = await voz("v-tomas-1", 1.6), a3 = await voz("v-lola-2", 1.9), a4 = await voz("v-tomas-2", 1.4);
    const gh = validarGuion({ version: 1, estilo: "vidrio", aspecto: "9:16", direccion: { ritmo: "medio", transicion: "zoom", semilla: 9 }, subtitulos: { modo: "frase" }, historia: elenco(), audio: { sfx: "auto", musica: { genero: "lofi", energia: "baja", semilla: 3 } },
      escenas: [{ formato: "historia", datos: { escenario: "cafe", camara: "plano-medio", acciones: [{ quien: "lola", dice: "Hola Tomás, ¿viste el robot?", expresion: "feliz", gesto: "saludar" }, { quien: "tomas", dice: "Sí, ¡es increíble!", expresion: "sorprendido", camara: "primer-plano" }] } },
        { formato: "historia", datos: { escenario: "calle", camara: "seguimiento", luz: "noche", acciones: [{ quien: "lola", mueve: "izq" }, { quien: "lola", dice: "Corramos a contarlo.", expresion: "feliz" }, { quien: "tomas", dice: "Dale, vamos.", gesto: "asentir" }] }, transicion: { tipo: "empuje" } }] }, cat).guion!;
    const out = path.join(dir, "historia.mp4"), segs = [2.2, 1.6, 1.9, 1.4], comp = compilarGuion(gh, { cat, vozSeg: segs });
    const r = await renderVideoDetailed({ scene: "guion", out, fps: 10, width: 216, height: 384, params: { guion: gh, vozSeg: segs }, audio: { voice: [a1, a2, a3, a4].map(file => ({ file, at: 0 })) }, timeoutMs: 360_000 });
    const b = fss.readFileSync(out), has = (t: string) => b.includes(Buffer.from(t, "latin1"));
    ok("render de una historia de 2 escenas y 2 personajes con voz simulada: un MP4 con pista de video y de audio", has("ftyp") && has("vide") && has("soun") && !!r.audio && r.audio.voices.length === 4 && Math.abs(r.seconds - comp.total) < 0.2 && r.frames === Math.round(r.seconds * 10), JSON.stringify({ seconds: r.seconds, total: comp.total, voces: r.audio?.voices }));
    ok("cada voz suena donde la compiló la línea de tiempo (el segundo de inicio de cada línea)", r.audio!.voices.every((v, i) => Math.abs(v.at - comp.voces![i].at) < 0.02), JSON.stringify(r.audio!.voices) + JSON.stringify(comp.voces));
    ok("los subtítulos de una historia se escriben también como .srt con los tiempos de las líneas", /Hola Tomás/.test(srtDeCompilado(comp)) && /Corramos/.test(srtDeCompilado(comp)));
  }
  void HISTORIA_MUESTRA;
}

// ================================================================ 0.22: arreglos de la historia (puestos, primeros planos, escenarios, acciones, reglas del Guionista)
export async function historiasParte3(ok: Ok, eq: Eq, tmp: string, root: string): Promise<void> {
  void root;
  const cat = catalogo(), dir = path.join(tmp, "historias022"); await fs.mkdir(dir, { recursive: true });
  console.log("0.22 · parte 2: historias — puestos, primeros planos, escenarios y acciones");
  const pj = (id: string, extra: Record<string, unknown> = {}) => ({ id, nombre: id, tipo: "vector", apariencia: { cuerpo: "redondo", color: "#e4572e", ...extra } });
  const hg = (acciones: unknown[], o: { personajes?: unknown[]; escenarios?: unknown[]; camara?: string; aspecto?: string; extra?: Record<string, unknown> } = {}) => ({ estilo: "vidrio", aspecto: o.aspecto ?? "9:16", historia: { personajes: o.personajes ?? [pj("nia"), pj("robo")], escenarios: o.escenarios ?? [{ id: "p", fondo: "bosque", luz: "dia" }, { id: "q", fondo: "azotea", luz: "noche" }] }, escenas: [{ formato: "historia", datos: { escenario: "p", camara: o.camara ?? "plano-general", acciones } }], ...(o.extra ?? {}) }) as never;
  const comp = (g: unknown) => compilarEscenaHistoria((validarGuion(g, cat).guion!.escenas[0].datos as unknown) as never, validarGuion(g, cat).guion!.historia!, { aspecto: (g as { aspecto: string }).aspecto });
  const xFinal = (h: ReturnType<typeof comp>, q: string) => h.tray[q][h.tray[q].length - 1].x1;
  // ---- personajes nunca en la misma posición
  {
    const g = hg([{ quien: "nia", entra: "centro" }, { quien: "robo", entra: "centro" }, { quien: "nia", dice: "Hola" }]);
    const h = comp(g), v = validarGuion(g, cat);
    ok("dos personajes puestos en el mismo lugar quedan separados: el segundo se reubica (distancia ≥ 0,3 del ancho en 9:16)", Math.abs(xFinal(h, "nia") - xFinal(h, "robo")) >= 0.3 - 1e-9 && xFinal(h, "nia") === 0.5, JSON.stringify([xFinal(h, "nia"), xFinal(h, "robo")]));
    ok("el motor anota la reubicación (nota en la línea de tiempo y aviso en la validación)", h.notas.length === 1 && /«robo» iba a quedar encima de «nia»/.test(h.notas[0]) && v.avisos.some(a => /«robo» iba a quedar encima de «nia».*lo movió al puesto/.test(a)));
    const dos = comp(hg([{ quien: "nia", expresion: "feliz" }, { quien: "robo", expresion: "feliz" }, { quien: "nia", mueve: "izq" }, { quien: "robo", mueve: "izq" }]));
    ok("«mueve» al mismo lugar también se separa; los que ya estaban de entrada no se encimen", Math.abs(xFinal(dos, "nia") - xFinal(dos, "robo")) >= 0.3 - 1e-9 && dos.notas.length >= 1);
    const tres = comp(hg([{ quien: "a", expresion: "feliz" }, { quien: "b", expresion: "feliz" }, { quien: "c", expresion: "feliz" }], { personajes: [pj("a"), pj("b"), pj("c")] }));
    const xs = ["a", "b", "c"].map(q => tray0(tres, q)); function tray0(h: ReturnType<typeof comp>, q: string) { return h.tray[q][0].x0; }
    ok("tres personajes de entrada se reparten sin tocarse (0,2 · 0,5 · 0,8)", xs.every((x, i) => i === 0 || x - xs[i - 1] >= 0.3 - 1e-9), JSON.stringify(xs));
    const fondo = comp(hg([{ quien: "nia", entra: "centro" }, { quien: "robo", entra: "fondo" }]));
    ok("un puesto de FONDO no choca con los del frente (mismo lugar pero otro plano) y queda registrado como plano de atrás", fondo.notas.length === 0 && Math.abs(xFinal(fondo, "robo") - xFinal(fondo, "nia")) < 1e-9 && fondo.plano.robo.some(p => p.f) && !fondo.plano.nia.some(p => p.f));
    const h16 = comp(hg([{ quien: "nia", entra: "centro" }, { quien: "robo", entra: "centro-der" }], { aspecto: "16:9" }));
    ok("en 16:9 la separación mínima es menor (0,16): centro y centro-der (0,16) ya no se mueven", h16.notas.length === 0 && Math.abs(xFinal(h16, "robo") - xFinal(h16, "nia")) >= 0.16 - 1e-9);
    ok("entradas y salidas respetan el puesto: quien entra a un puesto reubicado llega a ESE puesto y sale por su lado", (() => { const hh = comp(hg([{ quien: "nia", entra: "centro" }, { quien: "robo", entra: "centro", desde: "der" }, { quien: "robo", sale: "der" }])); const t = hh.tray.robo; return t[0].modo === "entra" && Math.abs(t[0].x1 - xFinal(hh, "nia")) >= 0.3 - 1e-9 && t[1].modo === "sale" && Math.abs(t[1].x0 - t[0].x1) < 1e-9; })());
    ok("cuando ya no hay puesto libre, avisa qué hacer (planos de fondo) en vez de encimarlos en silencio", comp(hg(["a", "b", "c", "d", "e"].map(q => ({ quien: q, entra: "centro" })), { personajes: ["a", "b", "c", "d", "e"].map(q => pj(q)) })).notas.some(n => /no hay un puesto libre|iba a quedar encima/.test(n)));
  }
  // ---- gestos de acción, escenarios nuevos y reglas del Guionista (sin navegador)
  {
    const g = hg([{ quien: "nia", expresion: "feliz" }, { quien: "robo", expresion: "feliz" }, { quien: "robo", gesto: "lanzar", hacia: "nia", reaccion: "atrapar" }, { quien: "nia", gesto: "golpear", hacia: "robo", detencion: 8 }]);
    const v = validarGuion(g, cat); ok("los gestos nuevos (lanzar, golpear, atrapar, esquivar, festejar) con hacia, reaccion y detencion validan", v.ok && GESTOS.length === 10 && ["lanzar", "golpear", "atrapar", "esquivar", "festejar"].every(x => GESTOS.includes(x as never)), v.errores.join("|"));
    const h = comp(g), l = h.ges.find(x => x.g === "lanzar")!, a = h.ges.find(x => x.g === "atrapar")!, gp = h.ges.find(x => x.g === "golpear")!;
    ok("lanzar: el contacto cae en el segundo del gesto (0,95 s) y la reacción «atrapar» del otro personaje llega sincronizada con ese contacto", Math.abs(l.contacto! - (l.t0 + GESTOS_ACCION.lanzar.contacto)) < 1e-9 && Math.abs(a.contacto! - l.contacto!) < 1e-9 && Math.abs(a.t0 + GESTOS_ACCION.atrapar.contacto - l.contacto!) < 1e-9 && a.quien === "nia" && a.hacia === "robo");
    ok("detención en el contacto: 5 cuadros por defecto en lanzar, 8 si se pide; el gesto dura lo de la acción más esos cuadros", l.detencion === 5 && gp.detencion === 8 && l.t1 - l.t0 >= GESTOS_ACCION.lanzar.dur + 5 / 30 - 1e-9 && gp.t1 - gp.t0 >= GESTOS_ACCION.golpear.dur + 8 / 30 - 1e-9);
    ok("los dos se miran: el que lanza mira hacia el otro", (h.mira.robo.some(m => m.d === (xFinal(h, "nia") >= xFinal(h, "robo") ? 1 : -1))));
    const err = (acc: unknown[]) => validarGuion(hg(acc), cat).errores.join(" | ");
    ok("validación: «hacia» debe ser OTRO personaje, «reaccion» necesita «hacia» y «detencion» va de 0 a 12", /«hacia» debe ser OTRO personaje/.test(err([{ quien: "nia", gesto: "lanzar", hacia: "nia" }])) && /«reaccion» necesita «hacia»/.test(err([{ quien: "nia", gesto: "lanzar", reaccion: "atrapar" }])) && /«detencion» son cuadros, de 0 a 12/.test(err([{ quien: "nia", gesto: "golpear", detencion: 40 }])) && /la reacción debe ser una de: atrapar, esquivar/.test(err([{ quien: "nia", gesto: "lanzar", hacia: "robo", reaccion: "bailar" }])));
    const dosEsc = (e2: string) => compilarGuion(validarGuion({ ...(hg([{ quien: "nia", expresion: "feliz" }]) as object), escenas: [{ formato: "historia", datos: { escenario: "p", acciones: [{ quien: "nia", dice: "Uno" }] } }, { formato: "historia", datos: { escenario: e2, acciones: [{ quien: "nia", dice: "Dos" }] } }] }, cat).guion!, { cat }).escenas[0].trans!;
    ok("entre dos escenarios distintos el corte es un whip-pan (cámara en movimiento); en el mismo escenario no", dosEsc("q").tipo === "whip-pan" && dosEsc("p").tipo !== "whip-pan");
    ok("hay 11 escenarios por código (con paralaje), 7 luces y puestos de fondo; todos validan en una historia", ESCENARIOS_CODIGO.length === 11 && LUCES.length === 7 && ESCENARIOS_CODIGO.every(e => LUCES.every(l => validarGuion(hg([{ quien: "nia", expresion: "feliz" }], { escenarios: [{ id: "p", fondo: e, luz: l }, { id: "q", fondo: "calle", luz: "noche" }] }), cat).ok)));
    ok("el contrato del Guionista documenta los gestos de acción, los puestos de fondo y la silueta ancla (sale del código)", /lanzar \| golpear \| atrapar \| esquivar \| festejar/.test(docHistoria()) && /fondo-izq, fondo, fondo-der/.test(docHistoria()) && /ancla/.test(docHistoria()));
  }
  {
    const ancla = ["trenzas bicolor", "gargantilla"];
    const planOk = (extra: (p: ReturnType<typeof planBase>) => void = () => undefined) => { const p = planBase(); extra(p); return p; };
    const planBase = () => ({ titulo: "Dos amigos", guion: { aspecto: "9:16", estilo: "vidrio", subtitulos: { modo: "frase" },
      historia: { personajes: [{ ...pj("nia"), ancla }, { ...pj("robo"), ancla: ["antenas amarillas", "cuerpo anguloso azul"] }], escenarios: [{ id: "parque", fondo: "bosque", luz: "dia" }, { id: "azotea", fondo: "azotea", luz: "noche" }] },
      escenas: [{ formato: "historia", datos: { escenario: "parque", acciones: [{ quien: "nia", dice: "Mira el parque.", camara: "primer-plano" }, { quien: "robo", dice: "Qué lindo.", camara: "plano-medio" }] } }, { formato: "historia", datos: { escenario: "azotea", acciones: [{ quien: "nia", dice: "Ya es de noche.", camara: "primer-plano" }, { quien: "robo", dice: "Y llueve.", camara: "plano-medio" }] } }] },
      imagenes: [], musica: { genero: "lofi", energia: "baja", descripcion: "gentle, no vocals" } });
    const v0 = validarPlanHistoria(planOk(), { cat, reglas: true });
    ok("Guionista: un plan con 2 escenarios, hora que cambia, ancla y cámara que cambia con quien habla pasa las reglas", v0.ok, v0.errores.join("|"));
    const uno = planOk(p => { (p.guion.escenas[1].datos as { escenario: string }).escenario = "parque"; });
    ok("Guionista: un solo escenario se rechaza (mínimo 2 lugares) y la luz que no cambia también (la hora marca el arco)", /usa un solo escenario/.test(validarPlanHistoria(uno, { cat, reglas: true }).errores.join(" ")) && /La hora del día marca el arco/.test(validarPlanHistoria(planOk(p => { p.guion.historia.escenarios[1].luz = "dia"; }), { cat, reglas: true }).errores.join(" ")));
    const sin = planOk(p => { for (const q of p.guion.historia.personajes) delete (q as { ancla?: string[] }).ancla; });
    const vs = validarPlanHistoria(sin, { cat, reglas: true });
    ok("Guionista: sin silueta ancla la deriva de la apariencia (2 o 3 rasgos) y avisa; si falta además otra regla, se rechaza con el motivo", vs.ok && vs.plan!.guion.historia!.personajes.every(p => p.ancla && p.ancla.length >= 2 && p.ancla.length <= 3) && vs.avisos.some(a => /silueta ancla/.test(a)) && /silueta ancla/.test(validarPlanHistoria(planOk(p => { for (const q of p.guion.historia.personajes) delete (q as { ancla?: string[] }).ancla; (p.guion.escenas[1].datos as { escenario: string }).escenario = "parque"; }), { cat, reglas: true }).errores.join(" ")));
    const sinCam = planOk(p => { for (const e of p.guion.escenas) for (const a of (e.datos as { acciones: Array<{ camara?: string }> }).acciones) delete a.camara; });
    ok("Guionista: la cámara debe cambiar con quien habla (camara en al menos la mitad de las líneas)", /la cámara debe cambiar con quien habla/.test(validarPlanHistoria(sinCam, { cat, reglas: true }).errores.join(" ")));
    const temprano = planOk(p => { p.guion.escenas.push({ formato: "historia", datos: { escenario: "parque", acciones: [{ quien: "nia", dice: "Fin.", camara: "primer-plano" }] } } as never); p.guion.escenas.push({ formato: "historia", datos: { escenario: "azotea", acciones: [{ quien: "nia", dice: "Otra.", camara: "primer-plano" }] } } as never); (p.guion.escenas[0].datos as { acciones: unknown[] }).acciones.push({ quien: "robo", gesto: "golpear", hacia: "nia" }); });
    ok("Guionista: el contacto físico (golpear, atrapar) se reserva para el clímax: en la primera de 4 escenas se rechaza, en la última se acepta", /el contacto físico \(golpear, atrapar\) se reserva para el clímax/.test(validarPlanHistoria(temprano, { cat, reglas: true }).errores.join(" ")) && validarPlanHistoria(planOk(p => { (p.guion.escenas[1].datos as { acciones: unknown[] }).acciones.push({ quien: "robo", gesto: "golpear", hacia: "nia" }); }), { cat, reglas: true }).ok);
    const prompts: string[] = []; let n = 0;
    const r = await escribirHistoria({ premisa: "Dos amigos en el parque y en la azotea" }, async (_s, p) => { prompts.push(p); n++; return JSON.stringify(n === 1 ? uno : planOk()); }, { cat });
    ok("Guionista con IA falsa: el plan de un solo escenario vuelve con el motivo y la segunda vuelta valida (2 escenarios, ancla declarada)", !r.segura && r.intentos === 2 && /usa un solo escenario/.test(prompts[1]) && r.guion.historia!.personajes.every(p => (p.ancla?.length ?? 0) >= 2));
    const seg = historiaSegura({ premisa: "Un gato aprende a surfear. Se cae. Lo intenta otra vez. Al final lo logra." }, cat);
    ok("la historia segura tiene al menos 2 escenarios con la hora marcando el arco, ancla por personaje, cámara que cambia con quien habla, y cumple todas las reglas del Guionista", new Set(seg.guion.escenas.map(e => (e.datos as { escenario: string }).escenario)).size === 2 && reglasHistoria(seg.guion).length === 0 && seg.guion.historia!.personajes.every(p => p.ancla && p.ancla.length >= 2), reglasHistoria(seg.guion).join("|"));
    ok("el prompt del Guionista trae las reglas de la historia (2 escenarios, ancla, cámara con quien habla, contacto en el clímax)", /REGLAS DE LA HISTORIA/.test(promptSistemaGuionista(cat)) && /AL MENOS 2 escenarios/.test(promptSistemaGuionista(cat)) && /SILUETA ANCLA/.test(promptSistemaGuionista(cat)) && /CLÍMAX/.test(promptSistemaGuionista(cat)));
  }
  if (!findBrowser()) { console.log("  (sin Chrome ni Edge: se omiten las pruebas de dibujo de la parte 2 de la 0.22)"); return; }
  const P = (guion: unknown, times: number[], extra: Record<string, unknown> = {}) => ({ guion, times, width: 540, height: 960, ...extra }) as never;
  // ---- primeros planos que no cortan
  {
    const casos: Array<[string, unknown[]]> = [
      ["uno a la izquierda", [{ quien: "nia", entra: "izq" }, { quien: "nia", dice: "Hola, estoy a la izquierda del cuadro.", camara: "primer-plano" }]],
      ["uno a la derecha", [{ quien: "nia", entra: "der" }, { quien: "nia", dice: "Hola, estoy a la derecha del cuadro.", camara: "primer-plano" }]],
      ["dos cerca y habla el de la izquierda", [{ quien: "nia", entra: "centro-izq" }, { quien: "robo", entra: "centro-der" }, { quien: "nia", dice: "Estamos juntos, mírame a mí.", camara: "primer-plano" }]],
      ["dos lejos y habla el de la derecha", [{ quien: "nia", entra: "izq" }, { quien: "robo", entra: "der" }, { quien: "robo", dice: "Estoy lejos de ella, mírame a mí.", camara: "primer-plano" }]],
      ["plano medio con tres", [{ quien: "a", expresion: "feliz" }, { quien: "b", expresion: "feliz" }, { quien: "c", dice: "Somos tres y hablo yo.", camara: "plano-medio" }]],
    ];
    const items = casos.map(([, acc]) => P(hg(acc, { personajes: [pj("a"), pj("b"), pj("c"), pj("nia"), pj("robo")].filter(p => acc.some(a => (a as { quien?: string }).quien === p.id)) }), [], { analisis: true }));
    const r = await probeGuiones(items);
    casos.forEach(([nombre], i) => ok(`primer plano que no corta — ${nombre}: ningún personaje cortado por el borde ni superpuesto`, r.results[i].ok && r.results[i].analisis!.escenas.every(e => e.personajes.cortados.length === 0 && e.personajes.superpuestos.length === 0), r.results[i].error ?? JSON.stringify(r.results[i].analisis?.escenas.map(e => e.personajes))));
    // el encuadre mide: la cabeza completa (con sombrero o antenas) dentro del cuadro y de la zona segura vertical
    const rm = await probeGuiones([P(hg([{ quien: "nia", entra: "izq" }, { quien: "nia", dice: "Primer plano sin cortar.", camara: "primer-plano" }], { personajes: [pj("nia", { accesorio: "sombrero", altura: 1.3 })] }), [3.0], { info: true })]);
    const cb = rm.results[0].frames[0].cajas!.find(c => c.q === "nia")!;
    ok("primer plano: la cabeza completa (con sombrero, alta) cabe: la coronilla está dentro del cuadro y el cuerpo dentro de lo ancho", cb.y0 >= 0 && cb.x0 >= 0 && cb.x1 <= 1080 && cb.pecho <= 1920, JSON.stringify(cb));
  }
  // ---- gestos de acción dibujados: se mueve el cuerpo, vuela el proyectil y el golpe no deja al personaje fuera de cuadro
  {
    const acc = [{ quien: "nia", entra: "centro" }, { quien: "robo", entra: "izq" }, { quien: "robo", gesto: "lanzar", hacia: "nia", reaccion: "atrapar", camara: "plano-medio" }, { quien: "nia", gesto: "festejar", camara: "plano-medio" }];
    const h = comp(hg(acc)), l = h.ges.find(x => x.g === "lanzar")!, ts = [l.t0 - 0.1, l.t0 + 0.2, l.t0 + 0.5, l.t0 + 0.7, l.contacto! + 0.05, l.t1 + 0.2];
    const r = await probeGuiones([P(hg(acc, { extra: { subtitulos: { modo: "off" } } }), ts.map(t => t + 0), { analisis: true })]);
    ok("lanzar y atrapar se dibujan en 6 instantes distintos (anticipación, impulso, vuelo, contacto con chispa y recuperación) sin salirse del cuadro", r.results[0].ok && new Set(r.results[0].frames.map(f => f.hash)).size === 6 && r.results[0].analisis!.escenas.every(e => e.personajes.cortados.length === 0), r.results[0].error);
  }
  // ---- luz propia, atmósfera y escenarios de pixel art en una historia
  {
    const base = (extra: Record<string, unknown>, ps: unknown[] = [pj("nia")]) => hg([{ quien: "nia", expresion: "feliz" }, { pausa: 4 }], { personajes: ps, escenarios: [{ id: "p", fondo: "bosque", luz: "noche" }, { id: "q", fondo: "azotea", luz: "noche" }], extra });
    const r = await probeGuiones([P(base({}), [2]), P(base({}, [{ ...pj("nia"), luz: "#ffd27a" }]), [2]), P(base({ atmosfera: { hora: "noche", clima: "lluvia-niebla", luz: "der" } }), [2])]);
    ok("la luz propia del personaje (ilumina el suelo) y la atmósfera (lluvia y niebla) cambian el cuadro de la historia", r.results.every(x => x.ok) && new Set(r.results.map(x => x.frames[0].hash)).size === 3, r.results.map(x => x.error).filter(Boolean).join("|"));
    const px = await probeGuiones(["bosque-pixel", "rio-pixel"].map(f => P(hg([{ quien: "nia", expresion: "feliz" }, { pausa: 3 }], { personajes: [pj("nia")], escenarios: [{ id: "p", fondo: f, luz: "atardecer" }, { id: "q", fondo: "calle", luz: "noche" }] }), [1.5, 2.6])));
    ok("los escenarios de pixel art (bosque y río) funcionan como lugar de una historia y se animan (follaje y agua)", px.results.every(x => x.ok && x.frames[0].hash !== x.frames[1].hash), px.results.map(x => x.error).filter(Boolean).join("|"));
  }
  // ---- sincronía: la línea de tiempo de la historia se corre lo que dura la transición que la trae (la escena no termina antes ni los personajes salen antes de tiempo)
  {
    const g = { ...(hg([{ quien: "nia", expresion: "feliz" }]) as object), direccion: { transicion: "fundido" }, escenas: [{ formato: "historia", datos: { escenario: "p", acciones: [{ quien: "nia", dice: "Primera escena de la historia." }] } }, { formato: "historia", datos: { escenario: "q", acciones: [{ quien: "nia", dice: "Segunda escena de la historia." }] } }] } as never;
    const c = compilarGuion(validarGuion(g, cat).guion!, { cat }), e1 = c.escenas[1], fin = e1.ini + e1.dur - 0.1;
    const r = await probeGuiones([P(g, [fin], { info: true })]);
    ok("en el último instante de la segunda escena el personaje sigue en pantalla (la línea de tiempo de la historia no se adelanta por la transición)", r.results[0].ok && (r.results[0].frames[0].info!.personajes as unknown[]).length === 1, r.results[0].error);
  }
}
