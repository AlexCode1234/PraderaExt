/**
 * Rotación diaria del video (0.24): el «plan del día» es una operación pura (mismas entradas, mismo plan), nunca repite lo usado en los últimos
 * 14 días, el Director lo recibe como restricciones y el motor lo impone sobre el guion aunque la IA lo ignore. Sin red, sin GPU, sin navegador.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { validateFlow } from "../src/agent/contract";
import { catalogo, compilarGuion, validarGuion, type Guion } from "../src/runner/guion";
import { dirigir, escribirHistoria, direccionSegura, validarPlan, historiaSegura, recortarHistoria } from "../src/runner/director";
import { planDelDia, aplicarPlanDia, planLegible, semanaIso, parseUsos, TIPOS, FAMILIAS, formatosQueFaltan } from "../src/runner/rotacion";
import { runMerge } from "../src/runner/modules";
import { reparacionConexionVoz } from "../src/runner/entradas";
import { controlEntrada } from "../webview/entradas";
import type { TemplateVar } from "../src/types";
import { CARDS } from "../src/catalog";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;

const dia = (i: number) => { const d = new Date(Date.UTC(2026, 10, 18 + i)); return d.toISOString().slice(0, 10); };

export async function rotacionTests(ok: Ok, eq: Eq, _tmp: string, root: string): Promise<void> {
  const cat = catalogo();
  // ---- calendario
  eq("semana ISO: 2026-11-18 es miércoles de la semana 47", semanaIso("2026-11-18"), { anio: 2026, semana: 47, dia: 3 });
  eq("semana ISO: 2026-01-01 (jueves) es la semana 1 y 2025-12-29 también", [semanaIso("2026-01-01").semana, semanaIso("2025-12-29").semana, semanaIso("2025-12-29").anio], [1, 1, 2026]);
  eq("semana ISO: el domingo 2026-11-22 sigue en la semana 47", semanaIso("2026-11-22"), { anio: 2026, semana: 47, dia: 7 });
  ok("una fecha que no existe se rechaza con un mensaje claro", (() => { try { planDelDia({ fecha: "2026-02-30" }); return false; } catch (e) { return /no es una fecha/.test((e as Error).message); } })());
  // ---- determinismo y rotación
  eq("el mismo día da exactamente el mismo plan (puro)", planDelDia({ fecha: "2026-11-18" }), planDelDia({ fecha: "2026-11-18" }));
  const sem = Array.from({ length: 28 }, (_, i) => planDelDia({ fecha: dia(i) }));
  ok("28 días seguidos: nunca el mismo tipo de pieza dos días seguidos", sem.every((p, i) => i === 0 || p.tipo !== sem[i - 1].tipo), sem.map(p => p.tipo).join(","));
  eq("7 días seguidos cubren los 6 tipos de pieza", new Set(sem.slice(0, 7).map(p => p.tipo)).size, 6);
  ok("el tipo sale del día de la semana + la semana del año (índice = semana × 7 + día − 1)", sem.every(p => p.indice === p.semana * 7 + p.diaSemana - 1));
  ok("sin historial, el tipo es el del índice de rotación", sem.every(p => p.tipo === TIPOS[p.indice % TIPOS.length].id));
  ok("la clave de rotación junta tipo, casa, paleta y ritmo", sem.every(p => p.combo === `${p.tipo}|${p.casa}|${p.familia}|${p.ritmo}`));
  // ---- sin repetir combinaciones: 60 días encadenando el historial
  const hist: Array<{ fecha: string; tipo: string; combo: string }> = [];
  const largo: ReturnType<typeof planDelDia>[] = [];
  for (let i = 0; i < 60; i++) { const p = planDelDia({ fecha: dia(i), usados: hist }); largo.push(p); hist.push({ fecha: p.fecha, tipo: p.tipo, combo: p.combo }); }
  let repetida = "";
  largo.forEach((p, i) => { for (let j = Math.max(0, i - 14); j < i; j++) if (largo[j].combo === p.combo) repetida = `${dia(j)} y ${p.fecha}: ${p.combo}`; });
  ok("60 días con historial: ninguna combinación se repite dentro de 14 días", repetida === "", repetida);
  ok("y con historial tampoco el mismo tipo dos días seguidos", largo.every((p, i) => i === 0 || p.tipo !== largo[i - 1].tipo));
  ok("en 14 días hay variedad real: al menos 4 casas/paletas/ritmos distintos combinados y los 6 tipos", new Set(largo.slice(0, 14).map(p => p.combo)).size === 14 && new Set(largo.slice(0, 14).map(p => p.tipo)).size === 6);
  ok("ritmos, casas y familias de paleta distintos a lo largo de la quincena", new Set(largo.slice(0, 14).map(p => p.ritmo)).size >= 3 && new Set(largo.slice(0, 14).map(p => p.casa)).size >= 3 && new Set(largo.slice(0, 14).map(p => p.familia)).size >= 4);
  // una combinación usada ayer fuerza otra hoy; la misma fecha repetida da el mismo plan
  const base = planDelDia({ fecha: "2026-11-18" }), choque = planDelDia({ fecha: "2026-11-18", usados: [{ fecha: "2026-11-17", tipo: "x", combo: base.combo }] });
  ok("si el combo de hoy se usó ayer, hoy sale otro (mismo tipo, otra combinación)", choque.combo !== base.combo && choque.tipo === base.tipo);
  eq("lo anotado con la MISMA fecha (o futura) no cuenta: repetir el día da el mismo plan", planDelDia({ fecha: "2026-11-18", usados: [{ fecha: "2026-11-18", tipo: base.tipo, combo: base.combo }, { fecha: "2026-12-01", tipo: "x", combo: base.combo }] }).combo, base.combo);
  ok("un combo usado hace más de 14 días vuelve a estar disponible", planDelDia({ fecha: "2026-11-18", usados: [{ fecha: "2026-10-30", tipo: "x", combo: base.combo }] }).combo === base.combo);
  ok("el tipo de ayer y de anteayer se saltan (si el índice pedía repetirlo)", (() => { const t = planDelDia({ fecha: "2026-11-18", usados: [{ fecha: "2026-11-17", tipo: base.tipo, combo: "z" }] }); return t.tipo !== base.tipo; })());
  eq("temas recientes: solo los de los últimos 7 días", planDelDia({ fecha: "2026-11-18", usados: [{ fecha: "2026-11-15", tema: "agentes" }, { fecha: "2026-11-01", tema: "chips" }] }).temasRecientes, ["agentes"]);
  eq("parseUsos acepta texto JSON, listas y basura", [parseUsos('[{"fecha":"2026-11-01","tipo":"a"}]').length, parseUsos("no es json").length, parseUsos(undefined).length, parseUsos([{ fecha: 5 }, 3]).length], [1, 0, 0, 1]);
  // ---- el plan trae lo necesario y todo es válido para el motor
  ok("cada plan usa colores de la familia y una familia que existe", sem.every(p => FAMILIAS[p.familia] && p.paleta.fondo === FAMILIAS[p.familia].paleta.fondo));
  ok("estilo base, transición y música son válidos para el motor", sem.every(p => cat.estilos[p.estilo] && ["corte", "fundido", "deslizar", "cortina", "flash", "whip-pan", "zoom"].includes(p.transicion) && ["chiptune", "lofi", "corporativo", "percusion-anuncio"].includes(p.musica.genero)));
  ok("las piezas con atmósfera la traen (historia, dato, pixel) y las demás no", sem.every(p => (["historia-personajes", "dato-atmosfera", "pixel-art"].includes(p.tipo)) === !!p.atmosfera));
  ok("la historia lleva personajes y elenco; el resto no", sem.every(p => p.personajes === (p.tipo === "historia-personajes") && !!p.elenco === p.personajes));
  ok("la operación del Director sale del tipo: historia → «historia», lo demás → «video»", sem.every(p => p.operacion === (p.tipo === "historia-personajes" ? "historia" : "video")));
  { const dT = dia(sem.findIndex(p => p.tipo === "explicacion-terminal")), dO = dia(sem.findIndex(p => p.tipo !== "explicacion-terminal")), a = planDelDia({ fecha: dT, presentador: "~/p.png" }), b = planDelDia({ fecha: dO, presentador: "~/p.png" }), c = planDelDia({ fecha: dT });
    eq("el presentador solo entra si el tipo lo lleva Y hay imagen (y la ruta viaja en presentadorImagen)", [a.presentador, a.presentadorImagen, b.presentador, b.presentadorImagen, c.presentador, c.presentadorImagen], [true, "~/p.png", false, "", false, ""]); }
  ok("las restricciones para la IA nombran tipo, casa, paleta con colores, ritmo, formatos obligatorios y lo ya usado", (() => { const p = planDelDia({ fecha: "2026-11-18", usados: [{ fecha: "2026-11-17", combo: "a|b|c|d" }] }); return p.restricciones.includes(p.tipoNombre) && p.restricciones.includes(p.casa) && p.restricciones.includes(p.paleta.acento) && p.restricciones.includes("a|b|c|d") && (p.exigir.length === 0 || p.restricciones.includes("OBLIGATORIOS")); })());
  // ---- imponer el plan sobre un guion
  const pTerm = sem.find(p => p.tipo === "explicacion-terminal")!;
  const seg = direccionSegura({ tema: "Una IA nueva escribe código. Es más rápida. Cuesta menos. Cambia tu flujo de trabajo.", objetivo: "informar", semilla: 3 }, cat);
  const antes = JSON.stringify(seg.guion), ap = aplicarPlanDia(seg.guion, pTerm, cat);
  ok("aplicarPlanDia: casa, ritmo, transición, estilo y subtítulos salen del plan, aunque el guion traiga otros", ap.guion.direccion?.casa === pTerm.casa && ap.guion.direccion?.ritmo === pTerm.ritmo && ap.guion.direccion?.transicion === pTerm.transicion && ap.guion.estilo === pTerm.estilo && ap.guion.subtitulos?.estilo === pTerm.subtitulos.estilo, JSON.stringify(ap.cambios));
  ok("aplicarPlanDia: la paleta del día queda (con contraste garantizado) y la música es la del plan", ap.guion.direccion?.paleta?.fondo.toLowerCase() === pTerm.paleta.fondo.toLowerCase() && (ap.guion.audio?.musica as { genero?: string })?.genero === pTerm.musica.genero);
  ok("aplicarPlanDia no toca el guion de entrada (trabaja sobre una copia)", JSON.stringify(seg.guion) === antes);
  ok("el guion resultante sigue siendo válido y se compila", validarGuion(ap.guion, cat).ok && compilarGuion(ap.guion, { cat }).total > 5);
  const pAtm = sem.find(p => p.tipo === "dato-atmosfera")!, ap2 = aplicarPlanDia(seg.guion, pAtm, cat);
  ok("en las piezas con atmósfera, la hora y el clima del plan quedan en la dirección", ap2.guion.direccion?.atmosfera?.hora === pAtm.atmosfera!.hora && ap2.guion.direccion?.atmosfera?.clima === pAtm.atmosfera!.clima);
  ok("faltan formatos: el plan de terminal exige «dividida» y «terminal»", formatosQueFaltan({ escenas: [{ formato: "bloque" }] } as unknown as Guion, pTerm, false).length === 2 && formatosQueFaltan({ escenas: [{ formato: "dividida" }, { formato: "terminal" }] } as unknown as Guion, pTerm, false).length === 0);
  ok("«a|b» acepta cualquiera de los dos formatos", formatosQueFaltan({ escenas: [{ formato: "antes-despues" }] } as unknown as Guion, planDelDia({ fecha: dia(sem.findIndex(p => p.tipo === "antes-despues")) }), false).length === 0);
  // ---- voz distinta por personaje
  const pHis = sem.find(p => p.tipo === "historia-personajes")!, hs = historiaSegura({ premisa: "Dos amigos hablan de una IA nueva. Una cuenta el hecho. El otro duda." }, cat);
  const ah = aplicarPlanDia(hs.guion, { ...pHis, voces: ["voz-a", "voz-b"] }, cat);
  const vs = ah.guion.historia!.personajes.map(p => p.voz);
  ok("historia: cada personaje queda con una voz distinta (ids del plan y velocidades distintas)", vs.length >= 2 && vs[0]?.voz === "voz-a" && vs[1]?.voz === "voz-b" && new Set(vs.map(v => v?.velocidad)).size === vs.length, JSON.stringify(vs));
  const sinIds = aplicarPlanDia(hs.guion, pHis, cat).guion.historia!.personajes.map(p => p.voz?.velocidad);
  ok("sin ids de voz: velocidades distintas con la voz del equipo", new Set(sinIds).size === sinIds.length && sinIds.every(v => v !== undefined), JSON.stringify(sinIds));
  // ---- el Director con IA falsa recibe el plan, lo cumple o se le devuelve el motivo, y el motor lo impone
  const prompts: string[] = [];
  const extras = (n: number) => Array.from({ length: n }, (_, i) => (i % 2 ? { formato: "terminal", dur: 2.6, datos: { titulo: "~/ia", lineas: [{ texto: "paso " + i }, { texto: "listo", prompt: false }] } } : { formato: "contador", dur: 2.6, camara: "acercar", datos: { valor: 10 * (i + 1), sufijo: " %", etiqueta: "algo mejor" } }));
  const planOk = (casa: string, n = 9) => JSON.stringify({ titulo: "Prueba", guion: { aspecto: "9:16", estilo: "neon", direccion: { paleta: { fondo: "#0b0e14", texto: "#ffffff", acento: "#4fd1c5", acento2: "#f28c38" }, casa, ritmo: "medio", fondo: { tipo: "malla" }, transicion: "corte" }, subtitulos: { modo: "frase" }, escenas: [
    { formato: "gancho", datos: { frase: "Una *IA* nueva escribe código" }, voz: "Una IA nueva escribe código", camara: "acercar" },
    { formato: "dividida", dur: 3.5, camara: "izquierda", datos: { franjas: [{ texto: "Más rápida que antes" }, { formato: "lista", datos: { titulo: "Lo clave", items: ["Más rápida", "Más barata"] } }] } },
    { formato: "terminal", datos: { titulo: "~/ia", lineas: [{ texto: "ia correr" }, { texto: "listo", prompt: false }] } }, ...extras(n),
    { formato: "cta", datos: { texto: "Sigue leyendo", accion: "Lee más" }, voz: "Sigue leyendo", camara: "alejar" }] }, imagenes: [], musica: { genero: "lofi", energia: "baja", descripcion: "soft instrumental" } });
  const aburrido = JSON.stringify({ titulo: "x", guion: { aspecto: "9:16", estilo: "neon", direccion: { paleta: { fondo: "#0b0e14", texto: "#ffffff", acento: "#4fd1c5", acento2: "#f28c38" }, fondo: { tipo: "malla" } }, subtitulos: { modo: "frase" }, escenas: [
    { formato: "gancho", datos: { frase: "Una *IA* nueva" }, voz: "Una IA nueva", camara: "acercar" }, { formato: "lista", datos: { titulo: "A", items: ["uno", "dos"] }, camara: "izquierda", dur: 3 },
    { formato: "bloque", datos: { texto: "Mira esto" }, camara: "alejar", dur: 3 }, ...extras(9), { formato: "cta", datos: { texto: "Sigue", accion: "Lee" }, camara: "alejar" }] }, imagenes: [], musica: { genero: "lofi", energia: "baja", descripcion: "soft" } });
  let n = 0;
  const r1 = await dirigir({ datos: "Una IA nueva escribe código", objetivo: "informar", duracion: 20, imagenesLocales: false, plan: pTerm, revisiones: 0 }, async (_s, p) => { prompts.push(p); return n++ === 0 ? aburrido : planOk("collage"); });
  ok("el prompt del Director lleva el plan del día (restricciones con el tipo de pieza)", prompts[0].includes("PLAN DEL DÍA") && prompts[0].includes(pTerm.tipoNombre));
  ok("un plan sin los formatos del día se rechaza con el motivo y la IA reintenta", r1.intentos === 2 && /PLAN DEL DÍA exige/.test(prompts[1]) && /«dividida»/.test(prompts[1]) && !r1.segura, prompts[1]?.slice(-400));
  ok("aunque la IA pidió casa «collage», el motor impone la del día", r1.guion.direccion?.casa === pTerm.casa && r1.guion.direccion?.ritmo === pTerm.ritmo && r1.guion.estilo === pTerm.estilo && r1.avisos.some(a => /Plan del día impuesto/.test(a)), r1.avisos.join(" | "));
  ok("el plan del día cumplido (dividida + terminal) valida con las reglas de dirección", validarPlan(planOk("brillo"), { cat, reglas: true, imagenesDisponibles: false, plan: pTerm }).ok);
  ok("sin el plan del día, el mismo plan aburrido sí pasaba (el filtro nuevo no rompe lo de antes)", validarPlan(planOk("brillo"), { cat, reglas: true, imagenesDisponibles: false }).ok);
  // duración 30 a 45 s
  eq("el plan trae la duración: objetivo dentro de 30 a 45 (por defecto 38; 10 → 30; 90 → 45)", [planDelDia({ fecha: "2026-11-18" }).duracion, planDelDia({ fecha: "2026-11-18", duracion: 10 }).duracion, planDelDia({ fecha: "2026-11-18", duracion: "90" }).duracion, planDelDia({ fecha: "2026-11-18" }).duracionMax], [38, 30, 45, 45]);
  ok("las restricciones para la IA mencionan la duración", /DURACIÓN: unos 38 s/.test(pTerm.restricciones.replace(/unos \d+ s/, "unos 38 s")) && pTerm.restricciones.includes("30") && pTerm.restricciones.includes("45"));
  { const largo = JSON.parse(planOk("brillo", 16));
    const v = validarPlan(JSON.stringify(largo), { cat, reglas: true, imagenesDisponibles: false, plan: pTerm });
    ok("un plan de más de 45 s se rechaza con el motivo y qué hacer (reescribir con menos ideas, reducir pausas sin acelerar)", !v.ok && v.errores.some(e => /exige entre 30 y 45 s/.test(e) && /reescribe/.test(e) && /reduce las pausas/.test(e)), v.errores.join(" | ").slice(0, 400));
    const corto = JSON.parse(planOk("brillo", 0));
    const vc = validarPlan(JSON.stringify(corto), { cat, reglas: true, imagenesDisponibles: false, plan: pTerm });
    ok("y uno de menos de 30 s también", !vc.ok && vc.errores.some(e => /exige entre 30 y 45 s/.test(e) && /agrega/.test(e)), vc.errores.join(" | ").slice(0, 400)); }
  ok("sin el plan del día, un plan corto (4 escenas) no se rechaza por duración", validarPlan(planOk("brillo", 0), { cat, reglas: true, imagenesDisponibles: false }).ok);
  const rS = await dirigir({ datos: "x", imagenesLocales: false, plan: pTerm, revisiones: 0 }, async () => "no es json");
  ok("si la IA nunca entrega un plan válido, la dirección segura también recibe el plan del día", rS.segura && rS.guion.direccion?.casa === pTerm.casa && rS.guion.estilo === pTerm.estilo);
  // ---- el Guionista (historias)
  const hp: string[] = [];
  const rh = await escribirHistoria({ premisa: "Dos amigos cuentan una noticia de IA", duracion: 40, plan: pHis }, async (_s, p) => { hp.push(p); return "{}"; });
  ok("el Guionista también recibe el plan y, si cae a la historia segura, igual se le impone", hp[0].includes("PLAN DEL DÍA") && hp[0].includes(pHis.elenco!) && rh.guion.direccion?.casa === pHis.casa && rh.guion.estilo === pHis.estilo && rh.guion.historia!.personajes.every(p => p.voz?.velocidad !== undefined));
  // ---- último recurso: si solo falla el plan del día (duración), queda el último plan de la IA y no la dirección segura
  { const rLargo = await dirigir({ datos: "x", imagenesLocales: false, plan: pTerm, revisiones: 0 }, async () => planOk("brillo", 16));
    ok("Director: si la IA nunca acierta la duración, queda su último plan (no la dirección segura) con el aviso", !rLargo.segura && rLargo.guion.escenas.length >= 20 && rLargo.avisos.some(a => /no cumplió del todo el plan del día/.test(a)) && rLargo.guion.direccion?.casa === pTerm.casa, rLargo.avisos.join(" | ").slice(0, 300)); }
  { const hl = JSON.parse(JSON.stringify(hs.guion)); hl.escenas.forEach((e: { datos: { acciones: unknown[] } }) => { e.datos.acciones = Array.from({ length: 8 }, () => e.datos.acciones).flat(); });
    const rHL = await escribirHistoria({ premisa: "Dos amigos", plan: pHis }, async () => JSON.stringify({ titulo: "Larga", guion: hl, imagenes: [], musica: { genero: "lofi", energia: "baja", descripcion: "soft" } }));
    ok("Guionista: si la historia siempre se pasa de 45 s, queda su último plan con el aviso (no la historia segura) y recortada", !rHL.segura && rHL.avisos.some(a => /no ajustó la duración/.test(a)) && rHL.avisos.some(a => /Recorté \d+ línea/.test(a)) && rHL.guion.direccion?.casa === pHis.casa, rHL.avisos.join(" | ").slice(0, 400));
    ok("tras el recorte la historia cabe en 45 s, sigue siendo una historia válida y conserva cada escena con su primera y su última línea", compilarGuion(rHL.guion).total <= 45 && validarGuion(rHL.guion, cat).ok && rHL.guion.escenas.length === hl.escenas.length && rHL.guion.escenas.every((e, i) => { const a = (e.datos as unknown as { acciones: Array<{ dice?: string }> }).acciones.filter(x => x.dice), b = (hl.escenas[i].datos as { acciones: Array<{ dice?: string }> }).acciones.filter(x => x.dice); return a[0].dice === b[0].dice && a[a.length - 1].dice === b[b.length - 1].dice; }), String(compilarGuion(rHL.guion).total));
    const rec = recortarHistoria(historiaSegura({ premisa: "Una. Dos. Tres." }, cat).guion, 60, cat);
    eq("recortarHistoria no toca una historia que ya cabe", rec.quitadas, 0); }
  ok("el presupuesto de la duración va en las restricciones (segundos objetivo, mínimo y máximo, y palabras de narración o diálogo en total) tanto para la historia como para el video", [pHis, pTerm].every(p => /DURACIÓN: unos \d+ s; el plan se rechaza si dura menos de \d+ s o más de \d+ s/.test(p.restricciones) && /PRESUPUESTO: unas \d+ palabras de narración o diálogo EN TOTAL/.test(p.restricciones)), `${pHis.restricciones.slice(0, 300)} || ${pTerm.restricciones.slice(0, 300)}`);
  // ---- el plan escrito para leer
  const txt = planLegible(pTerm, { titulo: r1.titulo, guion: r1.guion, imagenes: r1.imagenes, musica: r1.musica }, { titulo: "Noticia X", url: "https://ejemplo.cl/x", fuente: "Ejemplo" }, { resumen: "HOJA: todo bien" }, cat);
  ok("el plan legible dice la noticia, el tipo, la combinación y escena por escena encuadre, luz, fondo, ritmo, texto y voz", /Noticia: Noticia X/.test(txt) && txt.includes(pTerm.tipoNombre) && txt.includes(pTerm.combo) && /ESCENA 1 —/.test(txt) && /Encuadre y movimiento/.test(txt) && /Luz/.test(txt) && /Fondo:/.test(txt) && /Ritmo:/.test(txt) && /Texto en pantalla:/.test(txt) && /Voz: «/.test(txt) && /HOJA: todo bien/.test(txt), txt.slice(0, 900));
  const txtH = planLegible(pHis, { titulo: rh.titulo, guion: rh.guion, imagenes: rh.imagenes, musica: rh.musica }, {}, {}, cat);
  ok("el plan legible de una historia incluye elenco, escenarios y las acciones con expresión y plano", /ELENCO/.test(txtH) && /ESCENARIOS/.test(txtH) && /expresión/.test(txtH) && /plano/.test(txtH), txtH.slice(0, 900));
  // ---- unir listas «except» (las noticias ya publicadas)
  const noticias = [{ url: "https://a.cl/1", titulo: "uno" }, { url: "https://a.cl/2", titulo: "dos" }, { url: "https://a.cl/3", titulo: "tres" }, { titulo: "sin url" }];
  eq("Unir listas · except con una lista de textos: quita las ya publicadas (sin mirar mayúsculas)", runMerge({ rows: noticias as never, with: ["https://A.cl/2", " https://a.cl/3"] as never, mode: "except", on: "url" } as never).map(x => (x as { titulo: string }).titulo), ["uno", "sin url"]);
  eq("except con filas y otra columna", runMerge({ rows: noticias as never, with: [{ link: "https://a.cl/1" }] as never, mode: "except", on: "url", onWith: "link" } as never).length, 3);
  eq("except con la segunda lista vacía deja todo", runMerge({ rows: noticias as never, with: "[]" as never, mode: "except", on: "url" } as never).length, 4);
  // ---- editor y contrato
  ok("la tarjeta «Plan del día» está en el catálogo del editor", CARDS.some(c => c.kind === "logic" && c.op === "plan-dia"));
  ok("validateFlow acepta la operación plan-dia", validateFlow({ schema: "pradera.flow/1", id: "x", name: "x", version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s1", kind: "logic", title: "Plan", op: "plan-dia", saveAs: "plan" }] }) === null);
  // ---- la plantilla del video diario
  const f = path.join(root, "templates", "video-diario-tecnologia.flow.json");
  ok("la plantilla del video diario existe", fs.existsSync(f));
  if (!fs.existsSync(f)) return;
  const tpl = JSON.parse(fs.readFileSync(f, "utf8"));
  eq("la plantilla del video diario valida (validateFlow)", validateFlow(tpl), null);
  const pasos = (tpl.flows?.[0]?.steps ?? tpl.steps) as Array<Record<string, unknown>>;
  const porId = (id: string) => pasos.find(s => s.id === id)!;
  ok("sin tarjetas de código (corre por horario sin aprobar código)", !pasos.some(s => s.kind === "code" || s.kind === "program"));
  eq("dispara todos los días a las 09:00 (cron) y se puede ejecutar a mano", [pasos[0].trigger, pasos[0].cron], ["cron", "0 9 * * *"]);
  ok("trae las entradas pedidas con APROBAR=si y PUBLICAR=api por defecto", ["FUENTES", "VOZ", "ELEVEN", "EFECTOS", "ASPECTO", "DURACION", "APROBAR", "PUBLICAR"].every(k => k in tpl.vars) && tpl.vars.APROBAR.default === "si" && tpl.vars.PUBLICAR.default === "api" && tpl.vars.EFECTOS.default === "no" && tpl.vars.ASPECTO.default === "9:16");
  ok("si Openverse no devuelve efectos, el flujo salta descarga y crédito; si devuelve uno, descarga y acredita", porId("f2a").op === "if" && porId("f2a").expr === "{{steps.efectos.length}}" && porId("f2a").then === "f3" && porId("f2a").else === "v1" && porId("f3").onError === "goto" && porId("f3").onErrorTo === "v1");
  ok("música: usa el plan musical del video sin conexión y cambia a archivo de ElevenLabs si la conexión está configurada; si ElevenLabs falla el flujo se detiene (el respaldo no se hace pasar por salida)", porId("m1").else === "m3" && porId("m2").next === "m4" && porId("m2").onError === "stop" && !porId("m2").onErrorTo && porId("m3").value === "generada" && porId("m4").value === "archivo" && porId("v1").music === "{{steps.musicMode}}", JSON.stringify(["m1", "m2", "m3", "m4", "v1"].map(i => { const s = porId(i) as Record<string, unknown>; return { id: i, op: s?.op, else: s?.else, next: s?.next, onErrorTo: s?.onErrorTo, value: s?.value, music: s?.music }; })));
  const vozVars: Record<string, TemplateVar> = { VOZ: { tipo: "conexion", clase: "voz" }, VOZ_ID: { tipo: "voz", de: "VOZ" } };
  const vozCs = [{ id: "eleven-personal", name: "Mi voz", kind: "elevenlabs", voices: [{ id: "qWWAqFomnJ99VwQLREfT", name: "Lucía" }] }];
  eq("recupera el id de voz guardado en VOZ solo al identificar una conexión ElevenLabs única y sin pisar otra elección", [
    reparacionConexionVoz("VOZ", vozVars.VOZ!, "qWWAqFomnJ99VwQLREfT", vozVars, { VOZ_ID: "qWWAqFomnJ99VwQLREfT" }, vozCs),
    reparacionConexionVoz("VOZ", vozVars.VOZ!, "qWWAqFomnJ99VwQLREfT", vozVars, { VOZ_ID: "otra-voz" }, vozCs),
    reparacionConexionVoz("VOZ", vozVars.VOZ!, "qWWAqFomnJ99VwQLREfT", vozVars, {}, [...vozCs, { ...vozCs[0], id: "eleven-trabajo", name: "Trabajo" }]),
    reparacionConexionVoz("VOZ", vozVars.VOZ!, "qWWAqFomnJ99VwQLREfT", vozVars, { VOZ_ID: "qWWAqFomnJ99VwQLREfT" }, [{ ...vozCs[0], voices: [] }]),
    reparacionConexionVoz("VOZ", vozVars.VOZ!, "qWWAqFomnJ99VwQLREfT", vozVars, { VOZ_ID: "qWWAqFomnJ99VwQLREfT" }, [{ ...vozCs[0], voices: [] }, { ...vozCs[0], id: "eleven-trabajo", name: "Trabajo", voices: [] }]),
  ], [{ conexion: "eleven-personal", entradaVoz: "VOZ_ID", voz: "qWWAqFomnJ99VwQLREfT", nombreConexion: "Mi voz", nombreVoz: "Lucía" }, undefined, undefined, { conexion: "eleven-personal", entradaVoz: "VOZ_ID", voz: "qWWAqFomnJ99VwQLREfT", nombreConexion: "Mi voz", nombreVoz: "qWWAqFomnJ99VwQLREfT" }, undefined]);
  const repararHtml = controlEntrada("VOZ", vozVars.VOZ!, { conexiones: vozCs as never, cuentas: [], perfiles: [], bases: [], valores: { VOZ: "qWWAqFomnJ99VwQLREfT", VOZ_ID: "qWWAqFomnJ99VwQLREfT" }, secretos: [], vars: vozVars });
  ok("el panel ofrece una acción de un clic para mover el id de voz a VOZ_ID y elegir su conexión real", repararHtml.includes('data-reparar-conexion="VOZ"') && repararHtml.includes('data-voz="VOZ_ID"') && repararHtml.includes('data-conexion="eleven-personal"') && repararHtml.includes('data-id-voz="qWWAqFomnJ99VwQLREfT"'));
  const repararSinCache = controlEntrada("VOZ", vozVars.VOZ!, { conexiones: [{ ...vozCs[0], voices: [] }] as never, cuentas: [], perfiles: [], bases: [], valores: { VOZ: "qWWAqFomnJ99VwQLREfT", VOZ_ID: "qWWAqFomnJ99VwQLREfT" }, secretos: [], vars: vozVars });
  ok("si hay una sola conexión ElevenLabs, la acción de reparación está disponible aunque falte cargar su catálogo de voces", repararSinCache.includes('data-conexion="eleven-personal"') && repararSinCache.includes('data-voz="VOZ_ID"'));
  const sonidoTpl = JSON.parse(fs.readFileSync(path.join(root, "templates", "sonido-para-video.flow.json"), "utf8"));
  const sonidoPasos = sonidoTpl.steps as Array<Record<string, unknown>>, sonidoPorId = (id: string) => sonidoPasos.find(s => s.id === id)!;
  ok("Sonido libre omite la descarga del efecto si la búsqueda no encontró nada y sigue con la música", validateFlow(sonidoTpl) === null && sonidoPorId("s3a").op === "if" && sonidoPorId("s3a").expr === "{{steps.efectos.length}}" && sonidoPorId("s3a").then === "s4" && sonidoPorId("s3a").else === "s5" && sonidoPorId("s4").onError === "continue");
  const ids = new Set(pasos.map(s => String(s.id)));
  ok("todos los saltos (then, else, next, switch) apuntan a una tarjeta que existe", pasos.every(s => [s.then, s.else, s.next, s.op === "switch" ? s.default : undefined, ...(Array.isArray(s.cases) ? (s.cases as Array<{ to?: string }>).map(c => c.to) : [])].every(t => t === undefined || t === null || t === "" || ids.has(String(t)))));
  ok("la aprobación va ANTES de cualquier publicación y los pasos que publican declaran writes", (() => { const iAp = pasos.findIndex(s => s.op === "approve"); const pubs = pasos.filter(s => s.channel === "linkedin" || (s.op === "compose")); return iAp >= 0 && pubs.every(s => pasos.indexOf(s) > iAp && s.writes === true); })());
  const bot = JSON.parse(fs.readFileSync(path.join(root, "docs", "ejemplos", "video-diario-tecnologia.bot.json"), "utf8"));
  ok("el bot de ejemplo apunta a la plantilla y trae las entradas", bot.schema === "pradera.bot/1" && bot.template?.id === tpl.id && ["FUENTES", "APROBAR", "PUBLICAR", "VOZ", "ELEVEN"].every(k => k in bot.vars));
}
