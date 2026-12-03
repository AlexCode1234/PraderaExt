/**
 * EDITORIAL · línea de producción por defecto de Homura (video-diario-tecnologia), Canelo (canelo-arquitectura) y Bruno (bruno-taller).
 * Orden: lectura profunda de la fuente → investigación en 2-4 fuentes más → laboratorio local si la prueba es gratis → ÁNGULO (aporte) → guion (modelo; reglas si falla)
 * → voz en una toma con tiempos → timeline → HTML único → mezcla con música bajo la voz → render → verificación (observaciones, no puertas) → hoja de contacto.
 * Lo único que impide el host: cifras fuera de las fuentes, planes que no se pueden dibujar y una página que lanza errores. Sin ángulo nuevo no se escribe guion.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { corpusDe, cotejarExtras, extrasDeRespuesta, leerFuente, parsearJSON, promptAngulo, promptInvestigacion, validarAngulo, type Angulo, type FuenteEditorial, type FuenteExtra } from "./editorialFuente";
import { DURACION_OBJETIVO_VOZ, esPlantillaEditorial, palabrasHabladas, planPorReglas, bloqueFuentes, fuentesUsadas, limpiarPlan, promptDirector, propuestaRecorte, recortarEscena, repararGolpes, temaDeCanal, textoPublicacion, validarPlan, type PlanEditorial, type VisualId, CANALES } from "./editorialGuion";
import { conEtiquetaIA, textosPorRed, type TextosRedes } from "./editorialTextos";
import { admiteComparacionLocal, elegirLaboratorio, fuenteDeMedicion, type Medicion } from "./editorialLab";
import { armarTimeline, srt, type DatosHtml } from "./editorialTimeline";
import { tokensDe, vozEleven, vozHiggs, vozLocal, type OpcionesEleven, type OpcionesVozHiggs, type ResultadoVoz } from "./editorialVoz";
import { armarHtml, hojaDeContacto, mezclar, renderizar } from "./editorialRender";
import { verificar, type Verificacion } from "./editorialVerificar";
import { modoDeIdea } from "./editorialIdeas";
import { laboratorioJuego } from "./editorialJuego";
import { laboratorioConstruccion } from "./editorialConstruccion";
import { descripcionMaterial, resolverMaterial, type Clip, type MaterialLab } from "./editorialMaterial";
import { ETIQUETA_IA, MAX_GENERADOS, producirGenerados, resolverGenerado, type DepsGenerado, type ResultadoGenerado, type UsoGenerado } from "./editorialGenerado";
import type { HiggsCli } from "../higgsCli";

export { esPlantillaEditorial };
export interface EntradaEditorial { /** Dónde ver o copiar el código (línea fija que se agrega a los textos; vacío = nada, nunca se inventa un enlace). */ dondeCodigo?: string; /** Devolución de la persona o del juez: la primera vuelta corrige el guion anterior con estas notas. */ notas?: string[]; /** Guion de la corrida anterior (plan.json) para corregirlo en vez de empezar de cero. */ planPrevio?: PlanEditorial; tema: string; plantillaId: string; texto: string; meta?: { titulo?: string; medio?: string; url?: string; autor?: string; fecha?: string }; carpeta: string; marca?: { acento?: string; nombre?: string }; listaDelDia?: string[]; extras?: FuenteExtra[]; /** false = no buscar fuentes nuevas con el modelo (las de `extras` bastan). */ investigar?: boolean; /** Palabras habladas por segundo medidas de la voz de este canal (el presupuesto de palabras se ajusta a ella). */ ritmoVoz?: number; /** Ángulo ya decidido (laboratorio propio): se valida igual pero no se le pide al modelo. */ angulo?: Angulo; semilla?: string; /** Rótulo corto para el pie (medio · autor). */ pie?: string }
export interface DepsEditorial {
  /** Modelo director (ángulo, guion, corrección). Si falla o no existe, el host elige visuales por reglas. */
  ia?: (system: string, prompt: string, fase: "investigacion" | "angulo" | "guion" | "correccion" | "laboratorio") => Promise<string>;
  /** Búsqueda de 2-4 fuentes adicionales (paso web/investigar del flujo). Si no se entrega, `ia(…, "investigacion")` hace la búsqueda con las herramientas web del modelo. */ investigar?: (tema: string, f: FuenteEditorial) => Promise<FuenteExtra[]>;
  laboratorio?: boolean; voz: { eleven?: OpcionesEleven; higgs?: OpcionesVozHiggs; permitirLocal?: boolean };
  musica?: (o: { segundos: number; prompt: string; canal: string }) => Promise<string | undefined>;
  /** HIGGSFIELD activado en la plantilla: la herramienta de terminal ya construida (con sus topes) y la calidad. Sin esto el visual «generado» ni se ofrece al director. */
  generado?: { cli: HiggsCli; calidad: DepsGenerado["calidad"]; cuadros?: DepsGenerado["cuadros"] };
  mediaDir: string; previa?: VisualId[]; guardarSecuencia?: (v: VisualId[]) => void; navegador?: string; log?: (s: string) => void; renderVideo?: boolean;
}
export interface ResultadoEditorial {
  ok: boolean; sinAngulo?: boolean; /** El laboratorio del canal (juego o medición) no produjo nada que mostrar: no hay video, y la observación dice por qué. */ sinLaboratorio?: boolean; /** Capturas y fragmentos reales que el laboratorio entregó (sin los cuadros). */ material?: Omit<MaterialLab, "clips">; observaciones: string[]; carpeta: string; angulo?: Angulo; extras: FuenteExtra[]; medicion?: Medicion; plan?: PlanEditorial; planPor: "modelo" | "reglas" | "ninguno";
  voz?: Omit<ResultadoVoz, "palabras">; datos?: DatosHtml; html?: string; archivo?: string; hoja?: string; verificacion?: Verificacion; musica?: string; errores: string[]; /** Texto de publicación (descripción/caption): el post del director + bloque «Fuentes:» con nombre y URL; también queda en publicacion.txt. */ publicacion?: string; /** Solo el bloque «Fuentes:» (lo pegan los textos de cada red: `{{steps.<producir>.fuentes?}}`). */ fuentes?: string; /** Texto propio de cada red (Instagram, TikTok, Threads, YouTube, LinkedIn): sin markdown, con «Fuentes:». */ textos?: TextosRedes; /** Lo que hizo el ciclo del guion: vueltas, lo corregido, lo pendiente y lo que hizo el host solo. */ dictamen?: DictamenEditorial; /** Material generado con IA (Higgsfield): qué se generó, cuánto costó y qué se omitió. Con material generado la pieza lleva la etiqueta de IA. */ ia?: { generado: boolean; etiqueta: string; usos: UsoGenerado[]; creditos: number; omitidas: string[] };
}
const MUSICA: Record<string, string> = {
  "video-diario-tecnologia": "Instrumental electronic ambient with a subtle pulse, curious and clean, tech documentary underscore, low energy, no vocals, steady dynamics so a voice-over sits on top",
  "canelo-arquitectura": "Warm minimal piano with soft strings and a gentle walking pulse, thoughtful engineering documentary underscore, low dynamics, no vocals, leaves space for a narrator",
  "bruno-taller": "Lo-fi tech groove with light percussion and playful synth arpeggios, workshop mood, steady and unobtrusive, no vocals, leaves space for a narrator",
  "software-construccion": "Calm modern electronic with soft pads and a light steady pulse, builder workshop documentary underscore, optimistic, low dynamics, no vocals, leaves space for a narrator",
  "codigo-arcade-un-minuto": "Chiptune-inspired upbeat arcade loop with warm 8-bit arpeggios and a soft bass, playful but unobtrusive, steady dynamics, no vocals, leaves space for a narrator",
};
/** Canales de idea: a la investigación web se le pide respaldar el PATRÓN con fuentes públicas (documentación, papers, posts de ingeniería), no buscar noticias ni código de ningún producto. */
const NOTA_INVESTIGACION = "ESTE CANAL NO ES DE NOTICIAS: la «fuente principal» es una prueba de laboratorio propia sobre un PATRÓN de construcción de software. Busca fuentes PÚBLICAS sobre el patrón (documentación oficial, papers, artículos de ingeniería de equipos conocidos) que expliquen por qué existe, cómo se aplica y cuándo no conviene. No busques noticias ni código de ningún producto privado. Si no hay una fuente pública buena, responde {\"fuentes\":[]}.";
const NOTA_ANGULO_IDEA = "ESTE CANAL NO ES DE NOTICIAS: la FUENTE PRINCIPAL es la prueba de laboratorio propia (problema, patrón, número medido, cuándo no usarlo, qué hacer hoy). El aporte es lo que el espectador aprende del patrón con ese número; las fuentes adicionales, si las hay, solo lo respaldan. Nunca respondas «sin ángulo»: el laboratorio ya produjo el contenido.";
/** Quita los «enlaces» que el director inventa para el laboratorio propio («laboratorio://juego-arcade»): no son una dirección pública y no se publican. */
export const sinEnlaceFalso = (t: string): string => t.replace(/\s*\(?laboratorio:\/\/[^\s)]*\)?/gi, "").replace(/\s+([.,;])/g, "$1").trim();
/** Ángulo de un minijuego, armado POR CÓDIGO desde lo que el laboratorio hizo (pasos con su explicación): no hay noticia ni hace falta preguntarle al modelo qué aporta. */
export function anguloDeJuego(m: MaterialLab): Angulo {
  const pasos = m.fragmentos.length;
  return { aporte: `Después de este video sabrás cómo se programa «${m.titulo}» en ${pasos} pasos de código y verás qué efecto tiene cada uno en el juego corriendo`, puntos: [...m.fragmentos.map(f => ({ texto: `${f.titulo}: ${f.explicacion}`, fuente: "fuente principal", tipo: "como" as const })), { texto: m.reto, fuente: "fuente principal", tipo: "consecuencia" as const }] };
}
/** Vueltas máximas de guion + correcciones con el director (cada una con la indicación concreta de lo que falta). */
export const VUELTAS_DIRECTOR = 4;
const similitud = (a: VisualId[], b?: VisualId[]) => (b?.length ? a.filter((v, i) => v === b[i]).length / a.length : 0);
const guardar = (carpeta: string, f: string, v: unknown) => fs.writeFileSync(path.join(carpeta, f), typeof v === "string" ? v : JSON.stringify(v, null, 2), "utf8");

/** Indicaciones que el host resuelve por sí mismo después de las vueltas (recorte de una escena, golpes separados). */
const HOST_ARREGLA = /casi seguidos|el presupuesto es \d+/;
export interface DictamenEditorial { /** Vueltas con el director (la primera es el guion; las demás, correcciones). */ vueltas: number; /** Indicaciones que el director atendió (aparecieron en una vuelta y ya no están en el plan final). */ corregido: string[]; /** Lo que quedó pendiente en el plan final, con su indicación. */ pendiente: string[]; /** Lo que hizo el host solo (recorte de una escena, golpes separados). */ hechoPorElHost: string[] }
/**
 * Guion con el modelo director: hasta VUELTAS_DIRECTOR intentos; cada vuelta recibe la indicación concreta de lo que falta y parte del mejor plan dibujable anterior.
 * Si al final el guion sigue pasado de palabras, el HOST recorta la escena de menor aporte (`propuestaRecorte`) y separa los golpes pegados (`repararGolpes`): el director no siempre recorta.
 * Devuelve el plan (o undefined si ninguno se pudo dibujar), los errores de la última vuelta y el DICTAMEN (qué se corrigió, qué quedó pendiente). Las observaciones del host se agregan a `obs`.
 * `notas` (una devolución de la persona o del juez) y `planPrevio` (el guion de la corrida anterior) hacen que la primera vuelta corrija ESE guion en vez de empezar de cero.
 */
export async function guionConDirector(o: { tema: string; fuente: FuenteEditorial; extras: FuenteExtra[]; angulo: Angulo; canal: ReturnType<typeof temaDeCanal>; previa?: VisualId[]; ritmoVoz?: number; ia: NonNullable<DepsEditorial["ia"]>; obs: string[]; notas?: string[]; planPrevio?: PlanEditorial; material?: MaterialLab; conGenerado?: boolean }): Promise<{ plan?: PlanEditorial; errs: string[]; pendientes: number; dictamen: DictamenEditorial }> {
  const { tema, fuente, extras, angulo, canal, ia, obs } = o;
  let plan: PlanEditorial | undefined, errs: string[] = [...(o.notas ?? [])], mejor: PlanEditorial | undefined = o.planPrevio, mejorPend = Infinity, mejorCorregir: string[] = []; // `mejor`: el plan dibujable con menos indicaciones pendientes
  const vistas = new Set<string>(); let vueltas = 0;
  for (let intento = 0; intento < VUELTAS_DIRECTOR && !plan; intento++) {
    vueltas++;
    const p = promptDirector({ tema, fuente, extras, angulo, canal, previa: o.previa, errores: errs, ritmoVoz: o.ritmoVoz, ...(o.material ? { material: descripcionMaterial(o.material), conCaptura: Object.keys(o.material.clips).length > 0 } : {}), ...(o.conGenerado ? { conGenerado: true } : {}), ...(mejor && (intento || o.planPrevio) ? { previo: mejor } : {}) });
    try {
      const crudo = parsearJSON<PlanEditorial>(await ia(p.system, p.prompt, intento ? "correccion" : "guion")); if (!crudo) { errs = ["la respuesta no era JSON"]; continue; }
      const res = resolverMaterial(limpiarPlan(crudo), o.material), cand = res.plan;   // el código y las capturas de pantalla son los REALES del laboratorio, nunca los que reescribe el modelo
      const v = validarPlan(cand, fuente, extras, angulo, o.ritmoVoz); if (res.errores.length) { v.ok = false; v.errores.push(...res.errores); }
      obs.push(...[...res.observaciones, ...v.observaciones].map(x => (intento ? `(vuelta ${intento + 1}) ` : "") + x));
      if (v.ok) {
        // lo que el HOST arregla solo (palabras de más → recorta una escena; golpes pegados → quita el segundo) no obliga a otra vuelta con el director (cada vuelta cuesta ~1-2 min)
        const delDirector = (v.corregir ?? []).filter(c => !HOST_ARREGLA.test(c)), pend = delDirector.length; for (const c of v.corregir ?? []) vistas.add(c);
        if (pend < mejorPend) { mejor = cand; mejorPend = pend; mejorCorregir = v.corregir ?? []; }
        if (!pend) plan = cand; else errs = delDirector;
      } else errs = v.errores;
    } catch (x) { errs = ["el modelo director falló: " + (x as Error).message]; }
  }
  if (!plan && mejor) { plan = mejor; obs.push(`tras ${VUELTAS_DIRECTOR} vuelta(s) con el director quedan ${mejorPend} indicación(es) sin atender: se usó el mejor plan, con las observaciones de arriba`); }
  const hechoPorElHost: string[] = [];
  if (plan) {
    // 1) pasado de palabras: el host recorta la escena de menor aporte (una a la vez, sin bajar de 6 escenas)
    for (let k = 0; k < 4; k++) {
      const v = validarPlan(plan, fuente, extras, angulo, o.ritmoVoz); if (!v.corregir?.some(c => /el presupuesto es \d+/.test(c))) break;
      const i = propuestaRecorte(plan); if (i === undefined) break;
      const m = `el host recortó la escena ${i + 1} («${plan.escenas[i].id}», ~${palabrasHabladas([plan.escenas[i].voz])} palabras) por pasarse del presupuesto de palabras`; hechoPorElHost.push(m); obs.push(m); plan = recortarEscena(plan, i);
    }
    // 2) golpes pegados: se separan solos
    const antes = JSON.stringify(plan.escenas.map(e => e.voz)); plan = repararGolpes(plan);
    if (JSON.stringify(plan.escenas.map(e => e.voz)) !== antes) { const m = "el host separó los golpes casi seguidos (quitó el segundo; el resto lo reparte en el tiempo de la escena)"; hechoPorElHost.push(m); obs.push(m); }
    mejorCorregir = validarPlan(plan, fuente, extras, angulo, o.ritmoVoz).corregir ?? [];
  }
  const pendiente = mejorCorregir, corregido = [...vistas].filter(c => !pendiente.includes(c));
  return { plan, errs, pendientes: pendiente.length, dictamen: { vueltas, corregido, pendiente, hechoPorElHost } };
}

export async function producirEditorial(e: EntradaEditorial, d: DepsEditorial): Promise<ResultadoEditorial> {
  const log = d.log ?? (() => undefined), obs: string[] = [], errores: string[] = [], carpeta = e.carpeta; fs.mkdirSync(carpeta, { recursive: true });
  const r: ResultadoEditorial = { ok: false, observaciones: obs, carpeta, extras: [], planPor: "ninguno", errores };
  const canal = temaDeCanal(e.plantillaId, e.marca), semilla = e.semilla ?? e.tema;
  // 0. canales de idea (Código Arcade, TuCanalDev): no hay noticia; el laboratorio propio escribe y corre el juego o la medición y ESO es la fuente principal
  const modo = modoDeIdea(e.plantillaId); let material: MaterialLab | undefined;
  if (modo) {
    if (!d.ia) { obs.push("este canal necesita un modelo para escribir su laboratorio y no hay ninguno disponible"); r.sinLaboratorio = true; guardar(carpeta, "observaciones.json", obs); return r; }
    const dirLab = path.join(carpeta, "laboratorio"), lab = modo === "juego" ? await laboratorioJuego({ idea: e.tema, dir: dirLab, ia: d.ia, navegador: d.navegador, log }) : await laboratorioConstruccion({ tema: e.tema, dir: dirLab, ia: d.ia, navegador: d.navegador, log });
    obs.push(...lab.observaciones);
    if (!lab.ok || !lab.material) { r.sinLaboratorio = true; obs.push(`sin laboratorio no hay qué mostrar: no se escribió guion (idea: «${e.tema}»)`); guardar(carpeta, "observaciones.json", obs); return r; }
    material = lab.material; r.medicion = material.medicion; const { clips: _c, ...ligero } = material; void _c; r.material = ligero; log(`  [editorial] laboratorio «${material.medicion.laboratorio}» listo en ${lab.intentos} intento(s): ${material.fragmentos.length} paso(s) con código real${Object.keys(material.clips).length ? ` y ${Object.values(material.clips).reduce((n, c) => n + c.cuadros.length, 0)} cuadros capturados` : ""}`);
  }
  // 1. lectura profunda de la fuente
  const fuente = leerFuente(material?.texto ?? e.texto, material ? { titulo: material.titulo } : e.meta); if (material) { fuente.autor = undefined; fuente.fecha = undefined; } guardar(carpeta, "fuente.json", { ...fuente, texto: fuente.texto.slice(0, 200) + "…", caracteres: fuente.texto.length });
  log(`  [editorial] fuente: ${fuente.cifras.length} cifra(s), ${fuente.nombres.length} nombre(s), autor ${fuente.autor ?? "?"}, fecha ${fuente.fecha ?? "?"}`);
  // 2. más allá de la fuente única
  const extras: FuenteExtra[] = [...(e.extras ?? [])];
  if (d.investigar) { try { extras.push(...await d.investigar(e.tema, fuente)); } catch (x) { obs.push("la investigación adicional falló: " + (x as Error).message); } }
  else if (d.ia && e.investigar !== false && modo !== "juego") { // el modelo busca y lee 2-4 fuentes reales; el host coteja cada extracto con la página
    try {
      const p = promptInvestigacion(fuente, e.tema, extras, modo ? NOTA_INVESTIGACION : undefined), nuevas = extrasDeRespuesta(await d.ia(p.system, p.prompt, "investigacion")), c = await cotejarExtras(nuevas);
      extras.push(...c.extras.flatMap(f => { const extractos = f.extractos.filter((_, i) => f.verificado[i]); return extractos.length ? [{ ...f, extractos }] : []; })); obs.push(...c.observaciones); log(`  [editorial] investigación: ${c.extras.length} fuente(s) leída(s) (${c.extras.map(x => x.medio).join(", ")})`);
      if (!c.extras.length) obs.push("la investigación no trajo fuentes adicionales con URL y extractos");
    } catch (x) { obs.push("la investigación adicional falló: " + (x as Error).message); }
  }
  // 3. laboratorio local (solo si la prueba es gratis, local y reproducible)
  if (material) extras.push(fuenteDeMedicion(material.medicion));
  else if (d.laboratorio !== false) {
    const lab = elegirLaboratorio(e.tema, e.texto);
    if (lab) { try {
      const dirLab = path.join(carpeta, "laboratorio"), previa = path.join(dirLab, "medicion.json");
      // una medición ya hecha en esta carpeta se reutiliza (el laboratorio de git tarda unos minutos); se borra la carpeta para repetirla
      const guardada = fs.existsSync(previa) ? (JSON.parse(fs.readFileSync(previa, "utf8")) as Medicion) : undefined;
      if (guardada?.laboratorio === lab.id) { r.medicion = guardada; log(`  [editorial] laboratorio «${lab.id}»: medición reutilizada de ${previa}`); }
      else { log(`  [editorial] laboratorio «${lab.id}»…`); r.medicion = await lab.ejecutar(dirLab, { log }); }
      extras.push(fuenteDeMedicion(r.medicion)); } catch (x) { obs.push(`el laboratorio «${lab.id}» no corrió: ${(x as Error).message}; la evidencia restante se atribuye a quien hizo la prueba o publicó el anuncio`); } }
    if (!r.medicion && !lab && d.ia && admiteComparacionLocal(e.tema)) {
      try {
        const local = await laboratorioConstruccion({ tema: e.tema, dir: path.join(carpeta, "laboratorio-comparacion"), ia: d.ia, navegador: d.navegador, log });
        obs.push(...local.observaciones);
        if (local.ok && local.material) {
          material = local.material;
          r.medicion = material.medicion;
          extras.push(fuenteDeMedicion(r.medicion));
        }
      } catch (x) { obs.push("El ejemplo local no entregó una medición: " + (x as Error).message); }
    }
  }
  r.extras = extras; guardar(carpeta, "fuentes-extra.json", extras);
  // 4. ángulo
  let angulo: Angulo | undefined;
  if (e.angulo) angulo = e.angulo; else if (modo === "juego" && material) angulo = anguloDeJuego(material); else if (d.ia) { const p = promptAngulo(fuente, extras, e.tema, e.listaDelDia, modo ? NOTA_ANGULO_IDEA : undefined); try { angulo = parsearJSON<Angulo>(await d.ia(p.system, p.prompt, "angulo")); } catch (x) { obs.push("el modelo no pudo decidir el ángulo: " + (x as Error).message); } }
  const va = validarAngulo(angulo, extras, fuente.medio, fuente.texto); obs.push(...(modo ? va.observaciones.filter(x => !/fuente\(s\) adicional/.test(x)) : va.observaciones)); r.angulo = angulo;
  if (angulo) guardar(carpeta, "angulo.json", angulo);
  if (!va.ok || !angulo) { r.sinAngulo = true; guardar(carpeta, "observaciones.json", obs); return r; }
  // 5. guion: modelo director → validación del host → hasta VUELTAS_DIRECTOR vueltas con la indicación concreta de lo que falta (recorte, atribuciones en la voz, conectores…) → reglas
  // Lo que pide el host fuera de lo que impide dibujar es observación: se le devuelve al director, y si tras las vueltas aún queda algo se acepta el mejor plan con esa observación.
  // HIGGSFIELD: se comprueba UNA vez antes de pedirle el guion al director; si la herramienta no está lista se dice por qué y el video sale sin material generado (nunca cae al API con llave)
  let generadoOk = false;
  if (d.generado) { try { const disp = await d.generado.cli.disponible(); if (disp.ok) { generadoOk = true; log(`  [editorial] Higgsfield por terminal listo (saldo ${disp.saldo ?? "?"} créditos)`); } else obs.push(`HIGGSFIELD está activado pero no se usó: ${disp.motivo} El video sale sin material generado.`); } catch (x) { obs.push(`HIGGSFIELD está activado pero no se pudo comprobar (${(x as Error).message.slice(0, 120)}): el video sale sin material generado.`); } }
  let plan: PlanEditorial | undefined, errs: string[] = [];
  if (d.ia) { const g = await guionConDirector({ tema: e.tema, fuente, extras, angulo, canal, previa: d.previa, ritmoVoz: e.ritmoVoz, ia: d.ia, obs, ...(material ? { material } : {}), ...(generadoOk ? { conGenerado: true } : {}), ...(e.notas?.length ? { notas: e.notas } : {}), ...(e.planPrevio ? { planPrevio: e.planPrevio } : {}) }); plan = g.plan; errs = g.errs; r.dictamen = g.dictamen; if (plan) r.planPor = "modelo"; }
  if (!plan) { obs.push("el modelo director no entregó un plan válido" + (errs.length ? ` (${errs.slice(0, 3).join("; ")})` : "") + ": el host eligió los visuales por reglas"); plan = limpiarPlan(planPorReglas({ tema: e.tema, fuente, angulo })); r.planPor = "reglas"; const v = validarPlan(plan, fuente, extras, angulo); if (!v.ok) { errores.push(...v.errores); guardar(carpeta, "observaciones.json", obs); r.plan = plan; return r; } obs.push(...v.observaciones); }
  const secuencia = plan.escenas.map(s => s.visual.tipo);
  if (similitud(secuencia, d.previa) > .34) obs.push("la secuencia de visuales se parece a la del video anterior de este canal");
  if (r.medicion && !plan.escenas.some(s => s.lab)) obs.push("hubo laboratorio pero ninguna escena lo marca (lab:true): el resultado propio no aparece rotulado");
  if (modo) plan = { ...plan, ...(plan.post ? { post: sinEnlaceFalso(plan.post) } : {}) };   // el laboratorio propio no tiene enlace público: nunca se inventa uno
  // material generado con IA: lo que el director pidió y se puede generar se genera ahora (con topes); lo demás pasa a un panel de texto y queda anotado
  let generados: ResultadoGenerado | undefined;
  { const res = resolverGenerado(plan, { habilitado: generadoOk, max: MAX_GENERADOS }); plan = res.plan; obs.push(...res.observaciones);
    if (generadoOk && res.pedidas.length && d.generado) { generados = await producirGenerados(plan, { cli: d.generado.cli, calidad: d.generado.calidad, carpeta: path.join(carpeta, "generado"), tema: canal, ...(d.generado.cuadros ? { cuadros: d.generado.cuadros } : {}), log }); plan = generados.plan; obs.push(...generados.observaciones); } }
  let usaIA = plan.escenas.some(x => x.visual.tipo === "generado");
  if (generados || usaIA) r.ia = { generado: usaIA, etiqueta: usaIA ? ETIQUETA_IA : "", usos: generados?.usos ?? [], creditos: Math.round((generados?.usos ?? []).reduce((a, u) => a + u.creditos, 0) * 10000) / 10000, omitidas: generados?.omitidas ?? [] };
  if (r.ia) guardar(carpeta, "metadatos-ia.json", r.ia);
  r.plan = plan; guardar(carpeta, "plan.json", plan);
  // canales de idea: «Fuentes:» solo con fuentes externas realmente leídas (el laboratorio propio no es una fuente pública y no hay un medio principal); sin ninguna, no hay bloque
  const usadas = fuentesUsadas(plan, extras).filter(x => !modo || !x.url.startsWith("laboratorio://")), fuentePub = modo ? { medio: undefined, url: undefined } : fuente, dondeCodigo = (e.dondeCodigo ?? "").trim();
  r.publicacion = textoPublicacion(plan.post, e.tema, fuentePub, usadas) + (dondeCodigo ? `\n\n${dondeCodigo}` : ""); guardar(carpeta, "publicacion.txt", r.publicacion); r.fuentes = bloqueFuentes(fuentePub, usadas); r.textos = textosPorRed({ plan, tema: e.tema, plantillaId: e.plantillaId, aporte: angulo.aporte, fuente: fuentePub, extras: usadas, ...(dondeCodigo ? { dondeCodigo } : {}) });
  if (usaIA) { r.textos = conEtiquetaIA(r.textos); r.publicacion = `${r.publicacion}\n\n${ETIQUETA_IA}`; guardar(carpeta, "publicacion.txt", r.publicacion); }   // las redes exigen marcar el contenido generado con IA
  guardar(carpeta, "textos-redes.json", r.textos);
  // 6. voz en una toma + timeline
  const { tokens, habla } = tokensDe(plan.escenas.map(s => s.voz)); guardar(carpeta, "habla.txt", habla);
  let voz: ResultadoVoz | undefined;
  // la misma voz con el mismo guion no se vuelve a pagar: la toma y sus tiempos quedan en voz-cache.json
  const huellaVoz = createHash("sha256").update(JSON.stringify([habla, d.voz.eleven?.voiceId ?? "local", d.voz.eleven?.model ?? ""])).digest("hex").slice(0, 24), cacheVoz = path.join(carpeta, "voz-cache.json");
  if (d.voz.higgs) {
    try {
      voz = await vozHiggs(tokens, d.voz.higgs, carpeta);
      // Una voz de Higgsfield reemplaza voz.wav. La huella anterior de ElevenLabs ya no corresponde a ese archivo.
      fs.rmSync(cacheVoz, { force: true });
    } catch (x) { obs.push("Higgsfield voz: " + (x as Error).message); }
  }
  if (!voz && fs.existsSync(cacheVoz) && fs.existsSync(path.join(carpeta, "voz.wav"))) { try { const c = JSON.parse(fs.readFileSync(cacheVoz, "utf8")) as { huella: string; voz: ResultadoVoz }; if (c.huella === huellaVoz) { voz = c.voz; log("  [editorial] voz reutilizada de voz-cache.json (mismo guion y misma voz)"); } } catch { /* se vuelve a pedir */ } }
  if (!voz && d.voz.eleven) { try { voz = await vozEleven(tokens, habla, d.voz.eleven, carpeta); fs.writeFileSync(cacheVoz, JSON.stringify({ huella: huellaVoz, voz })); } catch (x) { obs.push("ElevenLabs falló: " + (x as Error).message); } }
  if (!voz && fs.existsSync(cacheVoz)) fs.rmSync(cacheVoz, { force: true });
  if (!voz) { if (d.voz.permitirLocal === false) { errores.push("no hay voz disponible"); return r; } voz = await vozLocal(tokens, habla, carpeta); obs.push("voz local (System.Speech): no hubo una toma disponible del proveedor"); }
  if (voz.motor.startsWith("Higgsfield")) {
    r.ia = { generado: true, etiqueta: ETIQUETA_IA, usos: r.ia?.usos ?? [], creditos: Math.round(((r.ia?.creditos ?? 0) + (voz.creditos ?? 0)) * 10000) / 10000, omitidas: r.ia?.omitidas ?? [] };
    guardar(carpeta, "metadatos-ia.json", r.ia);
    if (!usaIA) {
      usaIA = true;
      r.textos = conEtiquetaIA(r.textos);
      r.publicacion += "\n\n" + ETIQUETA_IA;
      guardar(carpeta, "textos-redes.json", r.textos);
      guardar(carpeta, "publicacion.txt", r.publicacion);
    }
  }
  const { palabras, ...vsinP } = voz; r.voz = vsinP; { const n = palabrasHabladas(plan.escenas.map(x => x.voz)), ritmo = n / voz.duracion; if (voz.duracion > DURACION_OBJETIVO_VOZ + 1) obs.push(`la voz dura ${voz.duracion.toFixed(1)} s (${n} palabras habladas, ${ritmo.toFixed(2)}/s): sobre el objetivo de 40-55 s; con esta voz el presupuesto es ~${Math.round(ritmo * DURACION_OBJETIVO_VOZ)} palabras`); } log(`  [editorial] voz ${voz.motor} · ${voz.duracion.toFixed(1)} s · ${palabras.length} palabras`);
  const pie = e.pie ?? (modo ? (usadas[0] ? `FUENTE: ${usadas[0].medio.toUpperCase()}` : modo === "juego" ? "JUEGO REAL · CORRE EN ESTE EQUIPO" : "PRUEBA LOCAL · EJEMPLO FICTICIO") : `FUENTE: ${(fuente.medio ?? "").toUpperCase()}${fuente.autor ? " · " + fuente.autor.toUpperCase() : ""}`), fecha = (fuente.fecha ?? "").slice(0, 10);
  const rotuloLab = r.medicion ? r.medicion.declaracion.split(" · ").slice(0, 3).join(" · ") : undefined;
  const rotulosExternos = new Map<string, string>();
  for (const fuente of extras) {
    const tipo = fuente.tipoEvidencia === "prueba-terceros" ? "PRUEBA DE TERCEROS" : fuente.tipoEvidencia === "prueba-fabricante" ? "PRUEBA DEL FABRICANTE" : fuente.tipoEvidencia === "anuncio" ? "ANUNCIO" : undefined;
    if (tipo) rotulosExternos.set(fuente.medio, tipo + " · " + fuente.medio.slice(0, 38));
  }
  const tl = armarTimeline(plan, canal, palabras, voz.duracion, { semilla, previa: d.previa, pie, fecha, rotuloLab, rotulosExternos }); obs.push(...tl.observaciones); r.datos = tl.datos;
  guardar(carpeta, "timeline.json", tl.datos); fs.writeFileSync(path.join(carpeta, "subtitulos.srt"), srt(tl.datos.captions), "utf8");
  const htmlFile = path.join(carpeta, `${e.plantillaId}.html`); fs.writeFileSync(htmlFile, armarHtml((() => { const capt: Record<string, Clip> = { ...(material?.clips ?? {}), ...(generados?.clips ?? {}) }; return Object.keys(capt).length ? { ...tl.datos, capturas: capt } : tl.datos; })(), d.mediaDir), "utf8"); r.html = htmlFile;
  if (d.renderVideo === false) { r.ok = true; guardar(carpeta, "observaciones.json", obs); return r; }
  // 7. música bajo la voz + mezcla
  let musica: string | undefined;
  if (d.musica) { try { musica = await d.musica({ segundos: Math.ceil(tl.datos.duration) + 2, prompt: MUSICA[e.plantillaId] ?? MUSICA["video-diario-tecnologia"], canal: canal.nombre }); } catch (x) { obs.push("la música falló: " + (x as Error).message); } }
  if (!musica) obs.push("el video sale sin música de fondo");
  r.musica = musica; const mezcla = await mezclar({ voz: voz.archivo, musica, salida: path.join(carpeta, "mezcla.m4a"), duracion: tl.datos.duration });
  // 8. render, hoja y verificación
  const mp4 = path.join(carpeta, `${e.plantillaId}-editorial.mp4`);
  const sr = await renderizar({ html: htmlFile, salida: mp4, audio: mezcla, navegador: d.navegador, log, ...(usaIA ? { comentario: ETIQUETA_IA } : {}) });
  if (!sr.ok) { errores.push(...sr.errores.map(x => "la página lanzó un error: " + x)); guardar(carpeta, "observaciones.json", obs); return r; }
  r.archivo = mp4; r.hoja = await hojaDeContacto(htmlFile, tl.datos, path.join(carpeta, "hoja.jpg"), { navegador: d.navegador });
  r.verificacion = await verificar({ mp4, voz: voz.archivo, datos: tl.datos, avisosTexto: sr.avisosTexto, cajas: sr.cajas });
  guardar(carpeta, "verificacion.json", r.verificacion); obs.push(...r.verificacion.observaciones.map(o => `${o.tipo}: ${o.detalle}`));
  d.guardarSecuencia?.(secuencia); guardar(carpeta, "observaciones.json", obs); r.ok = true; return r;
}
void corpusDe; void CANALES;
