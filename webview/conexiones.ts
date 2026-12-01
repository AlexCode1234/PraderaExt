/**
 * Tools y MCP → Conexiones de IA (0.21): la lista de conexiones con su estado, su sesión propia y sus modelos, y el asistente «Crear conexión».
 * Solo HTML y eventos: todo lo que toca el equipo (el programa del inicio de sesión, carpeta de cuenta, llamadas, claves) lo hace el host. Aquí no pasa ni se muestra ningún secreto.
 * Del inicio de sesión (Claude y Codex, sin terminal) el webview solo conoce el SITIO (host), el código de un solo uso de Codex y un motivo corto; la dirección completa no llega aquí.
 * La clave se pide en un cuadro seguro del IDE y el inicio de sesión lo completa la persona en el navegador (o en la terminal, en Kiro y otros ejecutables).
 */
import type { ConnectionInfo, ConnModel, EstadoConexion, FromWebview, IngresoVista, ModelOrigin, RuntimeLocalVista } from "../src/types";
import { runtimeDe, ubicacionDe } from "../src/ubicacion";
import { vocesGuardadasHtml, bindVocesGuardadas } from "./vocesGuardadas";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Los pasos del asistente: 1 tipo · 2 nombre · 3 iniciar sesión (o clave) · 4 probar · 5 modelos. */
/** Rutas de una conexión «Local · Imagen» que la persona va escribiendo en el paso 2. */
export interface WizSd { exe: string; model: string; llm: string; vae: string; server: string }
export interface Wiz { step: 1 | 2 | 3 | 4 | 5; tipo: string; name: string; sd?: WizSd; id?: string; creando?: boolean; cambiarClave?: boolean; claveMsg?: string; nombreMsg?: string; url: string; bin: string; model: string; voice: string }
export const newWiz = (): Wiz => ({ step: 1, tipo: "claude", name: "", url: "", bin: "", model: "", voice: "" });
const SD_VACIO: WizSd = { exe: "", model: "", llm: "", vae: "", server: "" };

export const TIPOS: Array<[value: string, label: string, group: string]> = [
  ["claude", "Claude Code", "CLI en este equipo"], ["codex", "Codex", "CLI en este equipo"], ["kiro", "Kiro", "CLI en este equipo"], ["cli", "Otro ejecutable", "CLI en este equipo"],
  ["ollama", "Local · Ollama", "Local en este equipo"], ["localopenai", "Local · LM Studio / llama.cpp / servidor compatible con OpenAI", "Local en este equipo"], ["imagelocal", "Local · Imagen (stable-diffusion.cpp)", "Local en este equipo"],
  ["anthropic", "Anthropic (API key)", "Cloud · Proveedor por API"], ["openai", "API compatible con OpenAI", "Cloud · Proveedor por API"],
  ["image", "Imágenes (API compatible con OpenAI)", "Cloud · Proveedor por API"], ["voice", "Voz (API compatible con OpenAI)", "Cloud · Proveedor por API"], ["elevenlabs", "ElevenLabs (voz, efectos, música)", "Cloud · Proveedor por API"],
];
const NOMBRE: Record<string, string> = { claude: "Claude Code", codex: "Codex", kiro: "Kiro", cli: "Mi CLI", anthropic: "Claude API", openai: "OpenAI", ollama: "Ollama local", localopenai: "Servidor local", imagelocal: "Imagen local", image: "Generador de imágenes", voice: "Voz para narrar", elevenlabs: "ElevenLabs" };
export const esCli = (t: string) => t === "claude" || t === "codex" || t === "kiro" || t === "cli";
export const esTexto = (t: string) => t !== "image" && t !== "voice" && t !== "elevenlabs" && t !== "imagelocal";
/** Tipos del asistente que corren en este equipo (no piden clave). */
export const esLocalTipo = (t: string) => t === "ollama" || t === "localopenai" || t === "imagelocal";

const ESTADO: Record<EstadoConexion, [txt: string, cls: string]> = { conectada: ["Conectada", "ok"], sesion: ["Sesión vencida o sin iniciar", "bad"], noEncontrado: ["Programa no encontrado", "bad"], error: ["Error", "bad"] };
const ORIGEN: Record<ModelOrigin, string> = { servicio: "del servicio", programa: "del programa", fabrica: "de fábrica", manual: "escrito por ti" };
export const origenTxt = (o?: ModelOrigin) => (o ? ORIGEN[o] : "sin origen");
/** Las conexiones que la persona tiene abiertas en la lista (la lista se redibuja con cada novedad y no debe plegarlas). */
const abiertas = new Set<string>();
const fecha = (iso?: string) => (iso ? iso.slice(0, 16).replace("T", " ") : "");

// ---------------------------------------------------------------- panel de pasos de «Iniciar sesión» (sin terminal)
/** El avance del inicio de sesión de cada conexión, tal como lo manda el host. */
const ingresos = new Map<string, IngresoVista>();
/** Lo que la persona va escribiendo en el cuadro del código pegado (la lista se redibuja y no debe borrarlo). Se olvida al enviarlo. */
const pegado = new Map<string, string>();
export const ingresoDe = (id: string): IngresoVista | undefined => ingresos.get(id);
const ingresoActivo = (id: string) => { const f = ingresos.get(id)?.fase; return f === "preparando" || f === "abrir" || f === "esperando"; };
/** El host avisa un cambio: se guarda (o se quita si se canceló) y, si el asistente esperaba el inicio de sesión de esa conexión, pasa a «Probar». */
export function conexionIngreso(v: IngresoVista, w: Wiz | null): Wiz | null {
  if (v.fase === "cancelado") { ingresos.delete(v.id); pegado.delete(v.id); return w; }
  ingresos.set(v.id, v); abiertas.add(v.id);
  if (!v.pegar) pegado.delete(v.id);
  return v.fase === "ok" && w && w.id === v.id && w.step === 3 ? { ...w, step: 4 } : w;
}
/** «Cerrar» el panel de un ingreso terminado. */
export const cerrarIngreso = (id: string) => { ingresos.delete(id); pegado.delete(id); };
/** Se olvida todo (las pruebas). */
export const olvidarIngresos = () => { ingresos.clear(); pegado.clear(); };

/**
 * El panel de pasos: «Preparando…» → «Abre esta página para autorizar: <sitio> [Abrir] [Copiar enlace]» (+ «Tu código» en Codex) → «Esperando que termines en el navegador…» → «Sesión iniciada»,
 * o «No se pudo: <motivo> [Abrir en una terminal]». Si el programa pide un código pegado, aparece su cuadro. Todo texto va escapado; la dirección completa no está aquí: «Abrir» solo se lo pide al host.
 */
export function ingresoHtml(id: string): string {
  const v = ingresos.get(id); if (!v) return "";
  const i = esc(id), cancelar = `<button class="btn sm" data-ing-cancelar="${i}">Cancelar</button>`;
  let cuerpo: string;
  if (v.fase === "preparando") cuerpo = `<p class="ing-paso">Preparando…</p><div class="crow">${cancelar}</div>`;
  else if (v.fase === "abrir" || v.fase === "esperando") {
    cuerpo = `<p class="ing-paso">Abre esta página para autorizar: <b class="ing-host">${esc(v.host)}</b></p>
      <div class="crow"><button class="btn sm pri" data-ing-abrir="${i}">Abrir</button><button class="btn sm" data-ing-enlace="${i}">Copiar enlace</button></div>
      ${v.codigo ? `<p class="ing-paso">Tu código: <code class="ing-code">${esc(v.codigo)}</code> <button class="btn sm" data-ing-copiar-codigo="${i}">Copiar</button></p><p class="help">Ya se copió al portapapeles; la página te lo pide.</p>` : ""}
      ${v.fase === "esperando" ? `<p class="ing-paso">Esperando que termines en el navegador…</p>` : ""}
      ${v.pegar ? `<label class="ing-pegar">Pega aquí el código que te dio la página<input data-ing-codigo="${i}" value="${esc(pegado.get(id) ?? "")}" autocomplete="off" spellcheck="false" aria-label="Código de la página"></label><div class="crow"><button class="btn sm pri" data-ing-enviar="${i}">Enviar</button></div>` : ""}
      <div class="crow">${cancelar}</div>`;
  } else if (v.fase === "ok") cuerpo = `<p class="ing-paso ing-ok">Sesión iniciada.</p><div class="crow"><button class="btn sm" data-ing-cerrar="${i}">Cerrar</button></div>`;
  else cuerpo = `<p class="ing-paso ing-mal">No se pudo: ${esc(v.motivo ?? "error")}</p><div class="crow"><button class="btn sm pri" data-ing-terminal="${i}">Abrir en una terminal</button><button class="btn sm" data-ing-cerrar="${i}">Cerrar</button></div>`;
  return `<div class="ingreso" data-ingreso="${i}" role="status" aria-live="polite">${cuerpo}</div>`;
}

/** De dónde salió la lista, en una frase (sin presentar como verificado lo que no se probó). */
export function origenLista(ms: ConnModel[] | undefined, at?: string): string {
  if (!ms?.length) return "Sin modelos cargados.";
  const set = [...new Set(ms.map(m => m.origin ?? "manual"))].map(o => ORIGEN[o]);
  const probados = ms.filter(m => m.probado).length;
  return `Lista ${set.join(" + ")}${at ? ` · cargada ${fecha(at)}` : ""} · ${probados ? `${probados} probado${probados === 1 ? "" : "s"}` : "ninguno probado todavía"}.`;
}

// ---------------------------------------------------------------- 0.25: conexiones locales (Ollama, LM Studio / compatible, imagen local)
/** Bytes en texto corto (GB con un decimal desde 1 GB). */
export function bytesTxt(n?: number): string { if (n === undefined || !Number.isFinite(n)) return ""; return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`; }
/** Cuándo se descarga un modelo cargado: «siempre» (no se descarga) o «en N min». */
export function expiraTexto(expira: string | undefined, ahora = Date.now()): string {
  if (!expira) return "";
  if (expira === "siempre") return "se queda en memoria";
  const t = Date.parse(expira); if (Number.isNaN(t)) return "";
  const min = Math.round((t - ahora) / 60000);
  return min <= 0 ? "se descarga ya" : min < 60 ? `se descarga en ${min} min` : `se descarga en ${Math.round(min / 60)} h`;
}
const hayRuntime = (c: ConnectionInfo) => { const r = runtimeDe(c); return r === "ollama" || r === "openai"; };
/** Las insignias de un modelo de un runtime local: «cargado» (con VRAM y cuándo se descarga), tamaño y cuantización. Siempre con texto (no solo color). */
export function insigniasLocales(m: ConnModel): string {
  const carg = m.cargado === true ? `<span class="mbadge ok" title="Está en memoria ahora">cargado${m.vram ? ` · ${esc(bytesTxt(m.vram))} VRAM` : ""}${m.expira ? ` · ${esc(expiraTexto(m.expira))}` : ""}</span>` : m.cargado === false ? `<span class="mbadge">no cargado</span>` : "";
  return `${carg}${m.tamano ? `<span class="mbadge">${esc(bytesTxt(m.tamano))}</span>` : ""}${m.cuant ? `<span class="mbadge">${esc(m.cuant)}</span>` : ""}`;
}
/** El resumen de un runtime local: instalados y cargados ahora. */
export function resumenLocal(ms: ConnModel[] | undefined): string {
  const l = ms ?? [], carg = l.filter(m => m.cargado === true), saben = l.some(m => m.cargado !== undefined);
  return `${l.length} ${l.length === 1 ? "instalado" : "instalados"}${saben ? ` · ${carg.length} ${carg.length === 1 ? "cargado" : "cargados"} ahora${carg.length ? ` (${carg.map(m => m.id).join(", ")})` : ""}` : " · este servidor no dice cuáles están cargados"}`;
}
/** «Local · Imagen»: los archivos configurados y si existen en el disco (lo mira el host con `stat`; aquí solo se muestra). */
export function archivosHtml(c: ConnectionInfo): string {
  const a = c.archivos ?? [];
  return `<div class="cmodels" data-cm="${esc(c.id)}"><p class="help"><b>Archivos de stable-diffusion.cpp.</b> Pradera solo ejecuta el programa cuando una tarjeta «Imagen local» elige esta conexión; «Probar» solo mira que existan.</p>
    ${a.length ? `<ul class="mlist" aria-label="Archivos de la conexión">${a.map(f => `<li><b>${esc(f.etiqueta)}</b> <code>${esc(f.ruta || "sin configurar")}</code> <span class="mbadge ${f.existe ? "ok" : f.rol === "server" ? "" : "bad"}">${f.existe ? "existe" : f.ruta ? "no existe" : "falta"}</span></li>`).join("")}</ul>` : `<p class="help">Sin datos todavía: pulsa «Probar».</p>`}
    <div class="crow"><button class="btn sm" data-mrefresh-img="${esc(c.id)}" data-op="conn:test:${esc(c.id)}">Revisar archivos</button></div></div>`;
}
/** Los runtimes detectados en este equipo y todavía sin conexión, con «Agregar», y el botón de buscar de nuevo. */
export function sugerenciasHtml(locales: RuntimeLocalVista[] | undefined, buscando?: boolean): string {
  const lista = (locales ?? []).map(d => `<li class="sug"><span><b>${esc(d.nombre)}</b> detectado en <code>${esc(d.baseUrl)}</code> · ${d.modelos} ${d.modelos === 1 ? "modelo" : "modelos"}${d.cargados ? ` · ${d.cargados} cargado${d.cargados === 1 ? "" : "s"}` : ""}</span><button class="btn sm pri" data-sug-add="${esc(d.tipo)}|${esc(d.baseUrl)}|${esc(d.nombre)}" aria-label="Agregar ${esc(d.nombre)} como conexión">Agregar</button></li>`).join("");
  return `<div class="locales" role="region" aria-label="Runtimes locales"><div class="crow"><button class="btn sm" data-locales ${buscando ? "disabled" : ""}>${buscando ? "Buscando…" : "Buscar en este equipo"}</button><span class="help" role="status" aria-live="polite">${buscando ? "Mirando 127.0.0.1 (Ollama, LM Studio)…" : locales === undefined ? "Busca Ollama y LM Studio en este equipo (nada sale a internet)." : locales.length ? "Encontré esto sin conectar:" : "No encontré runtimes nuevos en este equipo."}</span></div>${lista ? `<ul class="mlist">${lista}</ul>` : ""}</div>`;
}

/** Los modelos de una conexión: lista con su origen, si se probó, cuál es el predeterminado, y «Agregar» / «Actualizar». */
export function modelosHtml(c: ConnectionInfo): string {
  if (c.kind === "imagelocal") return archivosHtml(c);
  if (c.type === "cloud" && c.kind && c.kind !== "text") return `<p class="help">Modelo: <code>${esc(c.model ?? "")}</code> (se cambia quitando y creando la conexión).</p>`;
  const ms = c.models ?? [];
  return `<div class="cmodels" data-cm="${esc(c.id)}">
    <p class="help"><b>Modelos.</b> ${hayRuntime(c) ? `<span role="status">${esc(resumenLocal(ms))}.</span> ` : ""}${esc(origenLista(ms, c.modelsAt))} ${c.model ? `Por defecto: <code>${esc(c.model)}</code>.` : `Por defecto: el que trae ${c.type === "cli" ? "el programa" : "el servicio"}.`}</p>
    ${ms.length ? `<ul class="mlist">${ms.map(m => `<li><code>${esc(m.id)}</code>${m.label && m.label !== m.id ? ` <span class="mlab">${esc(m.label)}</span>` : ""}
      ${hayRuntime(c) ? insigniasLocales(m) : ""}<span class="mbadge ${m.probado ? "ok" : m.fallo ? "bad" : ""}" title="${esc(m.fallo ?? "")}">${m.probado ? `probado ${esc(fecha(m.probado))}` : m.fallo ? "no respondió" : "sin verificar"}</span><span class="mbadge">${esc(origenTxt(m.origin))}</span>
      <button class="btn sm" data-mtest="${esc(c.id)}|${esc(m.id)}" data-op="conn:mtest:${esc(c.id)}|${esc(m.id)}">Probar modelo</button>
      <button class="btn sm" data-mdef="${esc(c.id)}|${esc(m.id)}" ${c.model === m.id ? "disabled" : ""}>${c.model === m.id ? "Por defecto" : "Usar por defecto"}</button>
      ${m.origin === "manual" ? `<button class="btn sm danger" data-mrm="${esc(c.id)}|${esc(m.id)}">Quitar</button>` : ""}</li>`).join("")}</ul>` : `<p class="help">${c.type === "cli" ? "Este programa no publica una lista de modelos: agrégalos a mano." : "Aún no se cargaron: pulsa «Actualizar modelos» (necesita la clave y que el servicio responda)."}</p>`}
    ${c.model ? `<button class="btn sm" data-mdef="${esc(c.id)}|">Volver al modelo del ${c.type === "cli" ? "programa" : "servicio"}</button>` : ""}
    <div class="madd"><input data-madd-in="${esc(c.id)}" placeholder="Agregar modelo (ej. ${c.cli === "claude" ? "opus" : "gpt-4o-mini"})" aria-label="Agregar modelo" spellcheck="false"><button class="btn sm" data-madd="${esc(c.id)}">Agregar modelo</button><button class="btn sm" data-mrefresh="${esc(c.id)}" data-op="conn:models:${esc(c.id)}">${hayRuntime(c) ? "Actualizar (instalados y cargados)" : "Actualizar modelos"}</button></div>
  </div>`;
}

const CLASE_TXT: Record<string, string> = { llave: "Clave rechazada o faltante", permiso: "Clave válida, sin permiso para esa función", cuota: "Cuota agotada (la clave está bien)", limite: "Límite de uso alcanzado (la clave está bien)", red: "Sin conexión con el servicio", otro: "Error" };
/** Una sola verdad por conexión: ¿el programa de un CLI está instalado? Si una prueba lo hizo responder (conectada o sesión vencida) está instalado aunque el sondeo de `--version` fallara; si la prueba dijo «no encontrado», no lo está. */
export function programaInstalado(c: ConnectionInfo): boolean {
  const e = c.prueba?.estado;
  if (e === "noEncontrado") return false;
  if (e === "conectada" || e === "sesion") return true;
  return !!c.found;
}
/** La etiqueta corta del estado de una conexión (la misma en la fila y en el detalle). Vacía si no hay nada que decir. */
export function etiquetaEstado(c: ConnectionInfo): string {
  const p = c.prueba;
  if (c.type === "cli" && !programaInstalado(c)) return "no instalado";
  if (!p) return "";
  if (c.type === "cloud") return (p.estado === "conectada" ? ESTADO.conectada[0] : p.clase ? CLASE_TXT[p.clase] : p.estado === "sesion" ? CLASE_TXT.llave : ESTADO[p.estado][0]).toLowerCase();
  return ESTADO[p.estado][0].toLowerCase();
}
/** El estado de la última prueba, con el botón que corresponde. */
export function estadoHtml(c: ConnectionInfo): string {
  const p = c.prueba, propio = c.type === "cli" && (c.cli === "claude" || c.cli === "codex"), noTexto = c.type === "cloud" && !!c.kind && c.kind !== "text", eleven = c.kind === "elevenlabs";
  const msg = propio ? `<div class="crow"><button class="btn sm" data-ctestmsg="${esc(c.id)}" data-op="conn:testMsg:${esc(c.id)}">Probar con un mensaje</button></div>` : "";
  const voz = eleven ? `<div class="crow"><button class="btn sm" data-cvoz="${esc(c.id)}" data-op="conn:voiceTest:${esc(c.id)}" title="Sintetiza una frase de unos 25 caracteres y gasta ese poco de tu cupo">Probar la voz (gasta unos caracteres)</button></div>` : "";
  if (!p) return `<p class="help">Sin probar. ${propio ? "«Probar» le pregunta al propio programa si hay una sesión iniciada (no gasta cupo); «Probar con un mensaje» hace una llamada mínima." : noTexto ? "«Probar» consulta la API de este proveedor con una lectura sin costo (no manda ningún mensaje)." : "«Probar» hace una llamada mínima."}</p>${msg}${voz}`;
  const [txt] = ESTADO[p.estado];
  const via = p.via === "estado" ? " · según el propio programa (sin gastar cupo)" : p.via === "mensaje" ? " · con un mensaje" : p.via === "lectura" ? " · lectura sin costo" : "";
  const etiqueta = c.type === "cloud" ? (p.estado === "conectada" ? txt : p.clase ? CLASE_TXT[p.clase] : p.estado === "sesion" ? CLASE_TXT.llave : txt) : txt;
  return `<p class="help"><b>Última prueba:</b> ${esc(etiqueta)} · ${esc(fecha(p.at))}${via}</p>${p.estado !== "conectada" && p.mensaje ? `<div class="errbox">${esc(p.mensaje)}</div>` : ""}${msg}${voz}`;
}

/** Qué sesión usa un CLI (solo claude y codex tienen carpeta de cuenta) y cómo cambiarla. */
export function sesionHtml(c: ConnectionInfo): string {
  if (c.type !== "cli") return "";
  if (c.cli !== "claude" && c.cli !== "codex") return `<p class="help"><b>Sesión.</b> Este programa guarda su propia sesión: «Iniciar sesión» abre una terminal para que la inicies ahí.</p>`;
  return `<p class="help"><b>Sesión.</b> ${c.configDir ? `Propia de esta conexión, en <code>${esc(c.configDir)}</code> (aislada del resto de tus herramientas).` : `La sesión global de ${c.cli === "claude" ? "Claude Code" : "Codex"} en este equipo (compartida con todo lo que lo use).`}</p>
    <div class="crow">${c.configDir ? `<button class="btn sm" data-ses="${esc(c.id)}|global">Usar la sesión global</button>` : `<button class="btn sm" data-ses="${esc(c.id)}|propia">Usar una sesión propia</button>`}<button class="btn sm" data-ses="${esc(c.id)}|carpeta">Elegir otra carpeta…</button></div>`;
}

// ---------------------------------------------------------------- 0.23.0: arranque limpio, procesos vivos y perfiles de agente
const ISO_TXT: Record<string, string> = {
  limpio: "Usa tu sesión pero NO carga tus hooks, plugins, memoria, instrucciones ni otros servidores MCP: el agente de Pradera arranca limpio y solo recibe lo que Pradera le pasa.",
  carpeta: "Usa la cuenta propia de esta conexión. Lo tuyo de siempre no entra, pero la sesión es otra (hay que iniciarla aparte).",
  global: "Como antes: carga TODO lo tuyo (hooks, plugins, memoria, instrucciones y servidores MCP). El agente de Pradera recibe instrucciones y herramientas que no le corresponden.",
};
/** Modo de aislamiento de una conexión Claude/Codex y estado de sus procesos vivos (solo Claude los usa). */
export function aislamientoHtml(c: ConnectionInfo): string {
  const a = c.agente; if (!a) return "";
  const op = (v: string, t: string) => `<option value="${v}" ${a.modo === v ? "selected" : ""}>${esc(t)}</option>`;
  const v = a.vivos, mem = v.memoriaMb !== undefined ? ` · ${v.memoriaMb} MB` : "", edad = v.edadMin !== undefined ? ` · el más viejo lleva ${v.edadMin} min` : "";
  const vivos = c.cli === "claude" ? `<p class="help"><b>Procesos vivos.</b> ${v.n ? `${v.n} ${v.n === 1 ? "conversación" : "conversaciones"} con su proceso` : "ninguno"}${v.reserva ? " + 1 en reserva" : ""}${mem}${edad}. Claude Code tarda unos segundos en arrancar: un proceso vivo responde los mensajes siguientes sin pagarlo.</p>
    <div class="crow"><button class="btn sm" data-cerrar-procesos="${esc(c.id)}" ${v.n || v.reserva ? "" : "disabled"}>Cerrar procesos</button></div>` : `<p class="help"><b>Procesos.</b> Este programa lanza uno por llamada (no tiene un modo persistente documentado).</p>`;
  return `<p class="help"><b>Arranque.</b> ${esc(ISO_TXT[a.modo] ?? "")}</p>
    <div class="crow"><label>Modo de arranque <select data-iso="${esc(c.id)}">${op("limpio", "Limpio (recomendado)")}${op("carpeta", "Cuenta propia (carpeta)")}${op("global", "Global (todo lo mío) — avanzado")}</select></label></div>
    ${a.modo === "global" ? `<div class="errbox">Modo global: el agente hereda tus hooks, plugins y servidores MCP personales. Úsalo solo si de verdad los necesitas.</div>` : ""}${vivos}`;
}
/** Perfiles de agente de la conexión (por uso): rol, herramientas de Pradera, servidores MCP, herramientas prohibidas y modelo. Campos simples. */
export function perfilesHtml(c: ConnectionInfo): string {
  const a = c.agente; if (!a) return "";
  const cajas = a.usos.map(u => {
    const k = `${esc(c.id)}|${u.uso}`, sin = u.posibles.length === 0;
    return `<fieldset class="pfbox" data-pfbox="${k}"><legend>${esc(u.nombre)}${u.editado ? " · personalizado" : ""}</legend>
      <label>Rol (prompt de sistema)<textarea data-pf="system" rows="3">${esc(u.system)}</textarea></label>
      <label>Modelo (vacío = el de la conexión)<input data-pf="modelo" value="${esc(u.modelo ?? "")}" placeholder="p. ej. haiku"></label>
      ${sin ? `<p class="help">Este uso no recibe herramientas ni servidores MCP.</p>` : `<div class="pfh">Herramientas de Pradera:${u.posibles.map(h => `<label class="chk"><input type="checkbox" data-pft="${esc(h)}" ${u.herramientas.includes(h) ? "checked" : ""}> ${esc(h)}</label>`).join("")}</div>
      <label>Otros servidores MCP (nombres de «Servidores MCP», separados por coma)<input data-pf="mcp" value="${esc(u.mcp.join(", "))}"></label>`}
      <label>Prohibir además (herramientas del programa, por coma)<input data-pf="prohibidas" value="" placeholder="ya prohibidas: ${esc(u.prohibidas.slice(0, 6).join(", "))}…"></label>
      ${u.uso === "objetivo" ? `<label class="chk"><input type="checkbox" data-pf="subagentes" ${u.subagentes ? "checked" : ""}> Subagentes (explorador, armador, revisor) para metas grandes</label>` : ""}
      <div class="crow"><button class="btn sm" data-pf-save="${k}">Guardar perfil</button><button class="btn sm" data-pf-reset="${k}" ${u.editado ? "" : "disabled"}>Volver al de fábrica</button></div></fieldset>`;
  }).join("");
  return `<details class="perfiles"><summary>Perfiles de agente</summary><p class="help">Lo que recibe la IA de esta conexión según para qué se use. Nunca recibe archivos, terminal ni internet propios, pase lo que pase aquí.</p>${cajas}</details>`;
}
const lista = (t: string) => t.split(",").map(x => x.trim()).filter(Boolean);

/** El subtítulo sin marcas, para el título (tooltip) con el texto completo. */
const subtituloPlano = (c: ConnectionInfo) => subtitulo(c).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
function subtitulo(c: ConnectionInfo): string {
  if (c.type === "cli") return `CLI · ${esc(c.bin ?? c.cli ?? "")}${c.version ? " · " + esc(c.version) : ""}${programaInstalado(c) ? "" : " · no instalado"}${c.configDir ? " · sesión propia" : c.cli === "claude" || c.cli === "codex" ? " · sesión global" : ""}`;
  if (c.kind === "imagelocal") { const f = (c.archivos ?? []).filter(a => a.rol !== "server"), falta = f.filter(a => !a.existe).length; return `Local · Imagen (stable-diffusion.cpp)${f.length ? (falta ? ` · faltan ${falta} archivo${falta === 1 ? "" : "s"}` : " · archivos listos") : ""}`; }
  if (hayRuntime(c)) { const ms = c.models ?? [], carg = ms.filter(m => m.cargado === true).length; return `Local · ${runtimeDe(c) === "ollama" ? "Ollama" : "API compatible con OpenAI"}${c.model ? " · " + esc(c.model) : ""}${ms.length ? ` · ${ms.length} instalados` : ""}${ms.some(m => m.cargado !== undefined) ? ` · ${carg} cargados` : ""}`; }
  return `${c.provider === "anthropic" ? "Anthropic" : c.provider === "elevenlabs" ? "ElevenLabs" : "API compatible con OpenAI"}${c.kind === "image" ? " · imágenes" : c.kind === "elevenlabs" ? ` · ElevenLabs${c.voice ? " · voz " + esc(c.voice) : ""}` : c.kind === "voice" ? ` · voz${c.voice ? " " + esc(c.voice) : ""}` : ""} · ${esc(c.model ?? "")}${c.hasKey ? "" : c.found ? " · local" : " · falta la clave"}`;
}

function lineaHtml(c: ConnectionInfo): string {
  const p = c.prueba, etiq = etiquetaEstado(c);
  const cls = c.type === "cli" && !programaInstalado(c) ? "bad" : p ? ESTADO[p.estado][1] : c.found ? "ok" : "off";
  return `<details class="line mcp conn" data-conn="${esc(c.id)}" ${abiertas.has(c.id) ? "open" : ""}><summary><i class="dot ${cls}"></i><div><b title="${esc(c.name)}">${esc(c.name)}</b><span title="${esc(subtituloPlano(c) + (etiq ? " · " + etiq : ""))}">${subtitulo(c)}${etiq ? ` · ${esc(etiq)}` : ""}</span></div>
      ${c.type === "cli" ? `<button class="btn sm" data-clogin="${esc(c.id)}" ${ingresoActivo(c.id) ? "disabled" : ""}>Iniciar sesión</button>` : `${runtimeDe(c) === "ollama" || c.kind === "imagelocal" ? "" : `<button class="btn sm" data-key="${esc(c.id)}" data-op="conn:key:${esc(c.id)}">Clave</button>`}`}
      <button class="btn sm" data-ctest="${esc(c.id)}" data-op="conn:test:${esc(c.id)}">Probar</button>${c.builtin ? "" : `<button class="btn sm danger" data-cdel="${esc(c.id)}">Quitar</button>`}</summary>
    ${idHtml(c)}${ingresoHtml(c.id)}${sesionHtml(c)}${aislamientoHtml(c)}${estadoHtml(c)}${vocesGuardadasHtml(c)}${modelosHtml(c)}${perfilesHtml(c)}</details>`;
}
/** 0.24.1: el id de la conexión, visible y copiable (lo que guarda una entrada de plantilla de tipo conexión; quien lo necesite a mano ya no tiene que adivinarlo). */
export function idHtml(c: Pick<ConnectionInfo, "id" | "name">): string {
  return `<p class="help cid">id: <code data-cid>${esc(c.id)}</code> <button type="button" class="btn sm" data-ccopy="${esc(c.id)}" aria-label="Copiar el id de ${esc(c.name)}">Copiar</button></p>`;
}

// ---------------------------------------------------------------- asistente «Crear conexión»
/**
 * 0.23.1: la clave de una conexión por API se escribe AQUÍ, en el paso, y viaja directo al host (mensaje `conn:keySave`) → SecretStorage.
 * El campo es de contraseña, sin autocompletar; «Mostrar» la deja a la vista solo unos segundos. Del host solo vuelve «tiene clave: sí/no» (nunca la clave).
 */
export function claveHtml(w: Wiz, c: ConnectionInfo | undefined): string {
  const tiene = !!c?.hasKey && !w.cambiarClave;
  const campo = tiene
    ? `<p class="help keyok" role="status" data-wkey-ok>Clave guardada (cifrada en el IDE) · <button class="btn sm" data-wkey-cambiar>Cambiar</button></p>`
    : `<p class="help">La clave se guarda cifrada en el IDE y no vuelve a mostrarse. ${c?.hasKey ? "Ya hay una guardada: escribe la nueva para reemplazarla." : "Todavía no hay una."}</p>
       <label>Clave de API<span class="keyrow"><input type="password" id="wClave" autocomplete="new-password" spellcheck="false" autocapitalize="off" aria-describedby="wKeyMsg" placeholder="Pega aquí la clave"><button type="button" class="btn sm" data-wver aria-pressed="false">Mostrar</button></span></label>
       <div class="crow"><button class="btn pri" data-wkeysave>Guardar clave</button>${c?.hasKey ? `<button class="btn" data-wkey-cancelar>Dejar la que hay</button>` : ""}</div>`;
  const prueba = c?.hasKey ? `<div class="crow"><button class="btn" data-wtest data-op="wiz:test:${esc(w.id ?? "")}">Probar</button></div>${c.prueba ? estadoHtml(c) : ""}` : "";
  return `${campo}<p class="help err" id="wKeyMsg" role="alert" ${w.claveMsg ? "" : "hidden"}>${esc(w.claveMsg ?? "")}</p>${prueba}`;
}
const PASOS = ["Tipo", "Nombre", "Iniciar sesión", "Probar", "Modelos"];
function wizHtml(w: Wiz, cs: ConnectionInfo[]): string {
  const c = w.id ? cs.find(x => x.id === w.id) : undefined, cli = esCli(w.tipo), texto = esTexto(w.tipo);
  const pasos = `<ol class="wsteps" aria-label="Pasos">${PASOS.map((p, i) => `<li class="${i + 1 === w.step ? "on" : i + 1 < w.step ? "done" : ""}"${i + 1 === w.step ? ` aria-current="step"` : ""}>${esc(p)}</li>`).join("")}</ol>`;
  let body = "";
  if (w.step === 1) {
    const grupos = [...new Set(TIPOS.map(t => t[2]))];
    body = `<label>¿Qué quieres conectar?<select id="wTipo">${grupos.map(g => `<optgroup label="${esc(g)}">${TIPOS.filter(t => t[2] === g).map(t => `<option value="${t[0]}" ${t[0] === w.tipo ? "selected" : ""}>${esc(t[1])}</option>`).join("")}</optgroup>`).join("")}</select></label>
      <p class="help">${cli ? "Un programa que ya tienes instalado. La conexión tendrá su propia sesión, iniciada desde Pradera, y los bots, el agente y el modo Objetivo la usan por su nombre." : "Un servicio por internet o un servidor local. La clave se pide en un cuadro seguro del IDE y se guarda cifrada."}</p>
      <button class="btn pri" data-wnext>Siguiente</button>`;
  } else if (w.step === 2) {
    body = `<label>Nombre<input id="wName" value="${esc(w.name)}" placeholder="${esc(NOMBRE[w.tipo])}"></label>
      ${w.tipo === "cli" ? `<label>Ejecutable y argumentos<input id="wBin" value="${esc(w.bin)}" placeholder="mi-cli --modo-no-interactivo"></label><p class="help">El prompt se le entrega por la entrada estándar y se lee su salida.</p>` : ""}
      ${["openai", "ollama", "localopenai", "image", "voice"].includes(w.tipo) ? `<label>URL base<input id="wUrl" value="${esc(w.url)}" placeholder="${w.tipo === "ollama" ? "http://localhost:11434/v1" : w.tipo === "localopenai" ? "http://127.0.0.1:1234/v1" : "https://api.openai.com/v1"}"></label>` : ""}
      ${w.tipo === "localopenai" ? `<p class="help">Sirve LM Studio (puerto 1234), llama.cpp server (8080), vLLM, KoboldCpp y cualquier servidor que hable la API de OpenAI (por ejemplo Colibrí, si la ofrece). Si está en otro equipo de tu red, igual cuenta como local.</p>` : ""}
      ${w.tipo === "imagelocal" ? imagenLocalCampos(w.sd ?? SD_VACIO) : ""}
      ${["voice", "elevenlabs"].includes(w.tipo) ? `<label>Voz<input id="wVoice" value="${esc(w.voice)}" placeholder="${w.tipo === "elevenlabs" ? "id de la voz (ElevenLabs → Voces → ID)" : "alloy"}"></label>` : ""}
      ${!cli && w.tipo !== "ollama" && w.tipo !== "imagelocal" ? `<label>Modelo (opcional)<input id="wModel" value="${esc(w.model)}" placeholder="${{ anthropic: "claude-sonnet-5-5", openai: "gpt-4o-mini", localopenai: "", image: "gpt-image-1", voice: "gpt-4o-mini-tts", elevenlabs: "eleven_multilingual_v2" }[w.tipo] ?? ""}"></label>` : ""}
      ${cli && w.tipo !== "cli" ? `<p class="help">Pradera crea para esta conexión una carpeta de cuenta propia en el almacenamiento de la extensión (nunca dentro de tu proyecto).</p>` : ""}
      ${w.nombreMsg ? `<p class="help err" role="alert">${esc(w.nombreMsg)}</p>` : ""}
      <div class="crow"><button class="btn" data-wback>Atrás</button><button class="btn pri" data-wcreate ${w.creando ? "disabled" : ""}>${w.creando ? "Creando…" : "Crear y seguir"}</button></div>`;
  } else if (w.step === 3) {
    body = cli
      ? `<p class="help">${w.tipo === "claude" || w.tipo === "codex" ? `Pulsa «Iniciar sesión»: Pradera lanza el inicio de sesión de ${w.tipo === "claude" ? "Claude Code" : "Codex"} por ti con la carpeta de cuenta de esta conexión, te muestra a qué página ir y tú autorizas en el navegador. No se abre ninguna terminal, y Pradera nunca pide ni guarda usuario, contraseña ni claves.` : `Se abre una terminal del IDE. Inicia sesión ahí con el propio programa (Pradera no escribe nada por ti).`}</p>
        ${ingresoHtml(w.id ?? "")}
        <div class="crow"><button class="btn pri" data-wlogin ${w.id && ingresoActivo(w.id) ? "disabled" : ""}>Iniciar sesión</button><button class="btn" data-wskip>${texto ? "Ya la tengo iniciada: seguir" : "Listo"}</button></div>`
      : w.tipo === "imagelocal"
        ? `${c ? archivosHtml(c) : ""}<div class="crow"><button class="btn" data-wtest data-op="wiz:test:${esc(w.id ?? "")}">Probar</button><button class="btn pri" data-wskip>Listo</button></div>${c?.prueba ? estadoHtml(c) : ""}`
      : w.tipo === "ollama"
        ? `<p class="help">Ollama local no necesita clave.</p><div class="crow"><button class="btn pri" data-wskip>${texto ? "Seguir" : "Listo"}</button></div>`
      : w.tipo === "localopenai"
        ? `<p class="help">La mayoría de los servidores locales no piden clave. Si el tuyo la pide, pulsa «Clave» en la lista después de crearla.</p><div class="crow"><button class="btn pri" data-wskip>Seguir</button></div>`
        : `${claveHtml(w, c)}<div class="crow"><button class="btn" data-wskip>${texto ? "Seguir" : "Listo"}</button></div>`;
  } else if (w.step === 4) {
    body = `<p class="help">${w.tipo === "claude" || w.tipo === "codex" ? "«Probar» le pregunta al propio programa si hay una sesión iniciada (no gasta cupo)." : "Una llamada mínima («responde solo: ok») para ver que la conexión funciona."}</p>
      <div class="crow"><button class="btn pri" data-wtest data-op="wiz:test:${esc(w.id ?? "")}">Probar</button>${cli && c?.prueba && c.prueba.estado !== "conectada" ? `<button class="btn" data-wlogin>Iniciar sesión</button>` : ""}<button class="btn" data-wskip>Seguir</button></div>
      ${c ? estadoHtml(c) : ""}`;
  } else {
    body = `${c ? modelosHtml(c) : ""}<div class="crow"><button class="btn pri" data-wdone>Listo</button></div>`;
  }
  return `<div class="form wiz" data-wiz><div class="wtop"><b>Crear conexión</b><button class="btn sm" data-wcancel>Cancelar</button></div>${pasos}${body}</div>`;
}

/** Las conexiones en dos grupos: Local (corre en este equipo) y Cloud (servicios por internet y programas de proveedores). */
export function grupoUbicacion(cs: ConnectionInfo[]): { local: ConnectionInfo[]; cloud: ConnectionInfo[] } {
  return { local: cs.filter(c => ubicacionDe(c) === "local"), cloud: cs.filter(c => ubicacionDe(c) !== "local") };
}
/** Los campos de rutas de «Local · Imagen» (paso 2 del asistente). */
function imagenLocalCampos(sd: WizSd): string {
  const f = (id: string, label: string, v: string, ph: string) => `<label>${label}<input id="${id}" value="${esc(v)}" placeholder="${esc(ph)}" spellcheck="false" autocomplete="off"></label>`;
  return `<p class="help">Rutas de stable-diffusion.cpp en este equipo. Solo se ejecuta el programa cuando una tarjeta «Imagen local» elige esta conexión.</p>
    ${f("wSdExe", "Programa sd-cli", sd.exe, "~/ia-local/sd/sd-cli.exe")}${f("wSdModel", "Modelo de difusión (.gguf)", sd.model, "~/ia-local/modelos/flux-2-klein-4b-Q4_0.gguf")}
    ${f("wSdLlm", "Modelo de texto (.gguf)", sd.llm, "~/ia-local/modelos/Qwen3-4B-Q4_K_M.gguf")}${f("wSdVae", "VAE (.safetensors)", sd.vae, "~/ia-local/modelos/flux2-vae.safetensors")}
    ${f("wSdServer", "sd-server (opcional)", sd.server, "~/ia-local/sd/sd-server.exe")}`;
}
export function conexionesHtml(cs: ConnectionInfo[], wiz: Wiz | null, locales?: RuntimeLocalVista[], buscandoLocales?: boolean): string {
  const g = grupoUbicacion(cs), grupo = (id: string, t: string, ayuda: string, l: ConnectionInfo[]) => `<section class="cgrupo" aria-labelledby="${id}"><h5 id="${id}">${t} <span class="mbadge">${l.length}</span></h5><p class="help">${ayuda}</p>${l.map(lineaHtml).join("")}</section>`;
  return `<h4>Conexiones de IA</h4><p class="help">Cada conexión tiene su sesión y sus modelos. El chat del agente, el modo Objetivo y los pasos de IA de los bots usan una de estas conexiones por su nombre.</p>
    ${sugerenciasHtml(locales, buscandoLocales)}
    ${grupo("cgLocal", "Local", "Corren en este equipo: Ollama, servidores compatibles con OpenAI y generación de imagen local. Se muestran los modelos instalados y los cargados ahora.", g.local)}
    ${grupo("cgCloud", "Cloud", "Servicios por internet y los programas de cada proveedor (Claude Code, Codex, ElevenLabs…).", g.cloud)}
    ${wiz ? wizHtml(wiz, cs) : `<button class="btn pri" id="cNew" style="margin-top:8px">Crear conexión</button>`}`;
}

/** Los eventos de la sección. `wiz()` / `setWiz()` guardan el estado del asistente en main.ts; `rerender` vuelve a dibujar el cajón. */
export function bindConexiones(root: HTMLElement, o: { post: (m: FromWebview) => void; run: (op: string, desc: string, btn: HTMLElement | null, msg: Record<string, unknown>, aviso?: string) => boolean; toast: (m: string, l?: "info" | "warn" | "error") => void; wiz: () => Wiz | null; setWiz: (w: Wiz | null) => void; rerender: () => void; conns: () => ConnectionInfo[] }) {
  bindVocesGuardadas(root, o);
  const $$ = <T extends HTMLElement>(sel: string, f: (el: T) => void) => root.querySelectorAll<T>(sel).forEach(f);
  const pair = (s: string) => { const i = s.indexOf("|"); return [s.slice(0, i), s.slice(i + 1)] as const; };
  $$<HTMLDetailsElement>("details.conn", d => d.addEventListener("toggle", () => { if (d.open) abiertas.add(d.dataset.conn!); else abiertas.delete(d.dataset.conn!); }));
  $$("[data-ccopy]", b => (b.onclick = e => {
    e.preventDefault(); const id = b.dataset.ccopy!;
    const aviso = () => { const code = b.parentElement?.querySelector("code"); if (code) { const r = document.createRange(); r.selectNodeContents(code); const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r); } o.toast("Selecciona el id y cópialo con Ctrl+C.", "warn"); };
    try { void navigator.clipboard.writeText(id).then(() => o.toast("Id copiado"), aviso); } catch { aviso(); }
  }));
  $$("[data-clogin]", b => (b.onclick = e => { e.preventDefault(); const id = b.dataset.clogin!; cerrarIngreso(id); abiertas.add(id); o.post({ type: "conn:login", id }); }));
  $$("[data-ctest]", b => (b.onclick = e => { e.preventDefault(); o.run(b.dataset.op!, "probar la conexión (abre el programa y puede tardar)", b, { type: "conn:test", id: b.dataset.ctest! }); }));
  $$("[data-locales]", b => (b.onclick = () => o.post({ type: "conn:locales" })));
  $$("[data-sug-add]", b => (b.onclick = () => {
    const [tipo, baseUrl, nombre] = b.dataset.sugAdd!.split("|");
    b.setAttribute("disabled", "");
    o.post({ type: "conn:add", conn: { name: nombre || NOMBRE[tipo === "ollama" ? "ollama" : "localopenai"], type: "cloud", provider: "openai", baseUrl, ...(tipo === "ollama" ? { ollama: true } : { local: true }) } });
  }));
  $$("[data-mrefresh-img]", b => (b.onclick = () => o.run(b.dataset.op!, "revisar los archivos de la imagen local", b, { type: "conn:test", id: b.dataset.mrefreshImg! })));
  $$("[data-cvoz]", b => (b.onclick = () => { o.run(b.dataset.op!, "sintetizar una frase de prueba", b, { type: "conn:voiceTest", id: b.dataset.cvoz! }); }));
  $$("[data-ctestmsg]", b => (b.onclick = () => { o.run(b.dataset.op!, "probar con un mensaje a la IA", b, { type: "conn:testMsg", id: b.dataset.ctestmsg! }); }));
  // ---- panel de pasos del inicio de sesión: los botones solo piden; el host decide y abre (nunca se manda una dirección desde aquí)
  $$("[data-ing-abrir]", b => (b.onclick = () => o.post({ type: "conn:loginAbrir", id: b.dataset.ingAbrir! })));
  $$("[data-ing-enlace]", b => (b.onclick = () => o.post({ type: "conn:loginCopiar", id: b.dataset.ingEnlace!, que: "enlace" })));
  $$("[data-ing-copiar-codigo]", b => (b.onclick = () => o.post({ type: "conn:loginCopiar", id: b.dataset.ingCopiarCodigo!, que: "codigo" })));
  $$("[data-ing-cancelar]", b => (b.onclick = () => o.post({ type: "conn:loginCancelar", id: b.dataset.ingCancelar! })));
  $$("[data-ing-terminal]", b => (b.onclick = () => { const id = b.dataset.ingTerminal!; cerrarIngreso(id); o.post({ type: "conn:loginTerminal", id }); o.rerender(); }));
  $$("[data-ing-cerrar]", b => (b.onclick = () => { cerrarIngreso(b.dataset.ingCerrar!); o.rerender(); }));
  $$<HTMLInputElement>("[data-ing-codigo]", i => (i.oninput = () => { pegado.set(i.dataset.ingCodigo!, i.value); }));
  $$("[data-ing-enviar]", b => (b.onclick = () => {
    const id = b.dataset.ingEnviar!, inp = root.querySelector<HTMLInputElement>(`[data-ing-codigo="${CSS.escape(id)}"]`), v = inp?.value.trim() ?? "";
    if (!v) return o.toast("Pega el código que te dio la página", "warn");
    o.post({ type: "conn:loginCodigo", id, codigo: v }); pegado.delete(id); if (inp) inp.value = "";       // se envía y se olvida
  }));
  $$("[data-ing-codigo]", i => (i.onkeydown = e => { if (e.key === "Enter") root.querySelector<HTMLElement>(`[data-ing-enviar="${CSS.escape(i.dataset.ingCodigo!)}"]`)?.click(); }));
  $$("[data-ses]", b => (b.onclick = () => { const [id, mode] = pair(b.dataset.ses!); o.post({ type: "conn:session", id, mode: mode as "propia" | "global" | "carpeta" }); }));
  $$<HTMLSelectElement>("[data-iso]", sel => (sel.onchange = () => o.post({ type: "conn:aislamiento", id: sel.dataset.iso!, modo: sel.value as "limpio" | "carpeta" | "global" })));
  $$("[data-cerrar-procesos]", b => (b.onclick = () => o.post({ type: "conn:cerrarProcesos" })));
  $$("[data-pf-save]", b => (b.onclick = () => {
    const [id, uso] = pair(b.dataset.pfSave!), box = root.querySelector<HTMLElement>(`[data-pfbox="${CSS.escape(b.dataset.pfSave!)}"]`); if (!box) return;
    const v = (n: string) => box.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-pf="${n}"]`);
    const herr = Array.from(box.querySelectorAll<HTMLInputElement>("[data-pft]"));
    o.post({ type: "conn:perfil", id, uso: uso as "chat" | "objetivo" | "tarjeta" | "juez", perfil: { system: v("system")?.value ?? "", modelo: v("modelo")?.value.trim() ?? "", ...(herr.length ? { herramientasPradera: herr.filter(h => h.checked).map(h => h.dataset.pft!), mcp: lista(v("mcp")?.value ?? "") } : {}), prohibidas: lista(v("prohibidas")?.value ?? ""), ...(uso === "objetivo" ? { subagentes: (v("subagentes") as HTMLInputElement | null)?.checked === true } : {}) } });
  }));
  $$("[data-pf-reset]", b => (b.onclick = () => { const [id, uso] = pair(b.dataset.pfReset!); o.post({ type: "conn:perfil", id, uso: uso as "chat" | "objetivo" | "tarjeta" | "juez", perfil: null }); }));
  $$("[data-mtest]", b => (b.onclick = () => { const [id, model] = pair(b.dataset.mtest!); o.run(b.dataset.op!, "probar el modelo", b, { type: "conn:modelTest", id, model }); }));
  $$("[data-mdef]", b => (b.onclick = () => { const [id, model] = pair(b.dataset.mdef!); o.post({ type: "conn:modelDefault", id, model }); }));
  $$("[data-mrm]", b => (b.onclick = () => { const [id, model] = pair(b.dataset.mrm!); o.post({ type: "conn:modelRemove", id, model }); }));
  $$("[data-mrefresh]", b => (b.onclick = () => o.run(b.dataset.op!, "pedir la lista de modelos al servicio", b, { type: "conn:models", id: b.dataset.mrefresh! })));
  $$("[data-madd]", b => (b.onclick = () => {
    const id = b.dataset.madd!, inp = root.querySelector<HTMLInputElement>(`[data-madd-in="${CSS.escape(id)}"]`), v = inp?.value.trim() ?? "";
    if (!v) return o.toast("Escribe el nombre del modelo", "warn");
    o.post({ type: "conn:modelAdd", id, model: v }); if (inp) inp.value = "";
  }));
  $$("[data-madd-in]", i => (i.onkeydown = e => { if (e.key === "Enter") root.querySelector<HTMLElement>(`[data-madd="${CSS.escape(i.dataset.maddIn!)}"]`)?.click(); }));

  // ---- «Clave» de la lista: el cuadro de arriba de la ventana (alternativa); el panel avisa mientras está abierto y, si se cancela, el botón queda como estaba
  $$("[data-key]", b => (b.onclick = e => {
    e.preventDefault(); const id = b.dataset.key!;
    if (!o.conns().some(c => c.id === id)) return o.toast("Esa conexión ya no está en la lista: recarga el cajón.", "warn");
    o.run("conn:key:" + id, "escribir la clave", b, { type: "conn:key", id }, "Escribe la clave en el cuadro de arriba de la ventana (Esc para cancelar).");
  }));
  // ---- asistente
  const w = o.wiz();
  root.querySelector<HTMLElement>("#cNew")?.addEventListener("click", () => { o.setWiz(newWiz()); o.rerender(); });
  if (!w) return;
  const keep = () => {                                    // lo escrito en los campos sobrevive a cada nuevo dibujo del cajón
    const v = (id: string) => root.querySelector<HTMLInputElement>(id)?.value.trim();
    const cur = o.wiz(); if (!cur) return cur;
    if (cur.step === 2) { cur.name = v("#wName") ?? cur.name; cur.bin = v("#wBin") ?? cur.bin; cur.url = v("#wUrl") ?? cur.url; cur.model = v("#wModel") ?? cur.model; cur.voice = v("#wVoice") ?? cur.voice;
      if (cur.tipo === "imagelocal") cur.sd = { exe: v("#wSdExe") ?? cur.sd?.exe ?? "", model: v("#wSdModel") ?? cur.sd?.model ?? "", llm: v("#wSdLlm") ?? cur.sd?.llm ?? "", vae: v("#wSdVae") ?? cur.sd?.vae ?? "", server: v("#wSdServer") ?? cur.sd?.server ?? "" }; }
    return cur;
  };
  const go = (step: Wiz["step"]) => { const cur = keep(); if (cur) { cur.step = step; o.setWiz(cur); o.rerender(); } };
  root.querySelector<HTMLSelectElement>("#wTipo")?.addEventListener("change", e => { const cur = o.wiz()!; cur.tipo = (e.target as HTMLSelectElement).value; o.setWiz(cur); o.rerender(); });
  $$("[data-wcancel]", b => (b.onclick = () => { o.setWiz(null); o.rerender(); }));
  $$("[data-wdone]", b => (b.onclick = () => { o.setWiz(null); o.rerender(); }));
  $$("[data-wback]", b => (b.onclick = () => go(1)));
  $$("[data-wnext]", b => (b.onclick = () => go(2)));
  $$("[data-wskip]", b => (b.onclick = () => { const cur = o.wiz()!; if (cur.step === 3 && !esTexto(cur.tipo)) { o.setWiz(null); o.rerender(); } else go(cur.step === 3 ? 4 : 5); }));
  const sinConexion = () => o.toast("Primero hay que crear la conexión: vuelve al paso «Nombre» y pulsa «Crear y seguir».", "warn");
  $$("[data-wlogin]", b => (b.onclick = () => { const cur = o.wiz(); if (!cur?.id) return sinConexion(); cerrarIngreso(cur.id); o.post({ type: "conn:login", id: cur.id }); }));
  $$("[data-wtest]", b => (b.onclick = () => { const cur = o.wiz(); if (!cur?.id) return sinConexion(); o.run("wiz:test:" + cur.id, "probar la conexión", b, { type: "conn:test", id: cur.id }); }));
  // ---- la clave se escribe en el paso (campo de contraseña dentro del panel)
  const msgClave = (t: string) => { const m = root.querySelector<HTMLElement>("#wKeyMsg"); if (m) { m.textContent = t; m.hidden = !t; } const cur = o.wiz(); if (cur) cur.claveMsg = t || undefined; };
  $$("[data-wver]", b => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const ocultar = () => { if (t) clearTimeout(t); t = undefined; const i = root.querySelector<HTMLInputElement>("#wClave"); if (i) i.type = "password"; b.textContent = "Mostrar"; b.setAttribute("aria-pressed", "false"); };
    b.onclick = () => { const i = root.querySelector<HTMLInputElement>("#wClave"); if (!i) return; if (i.type === "text") return ocultar(); i.type = "text"; b.textContent = "Ocultar"; b.setAttribute("aria-pressed", "true"); t = setTimeout(ocultar, 4000); };
    root.querySelector<HTMLInputElement>("#wClave")?.addEventListener("blur", ocultar);
  });
  $$("[data-wkey-cambiar]", b => (b.onclick = () => { const cur = o.wiz(); if (cur) { cur.cambiarClave = true; cur.claveMsg = undefined; o.setWiz(cur); o.rerender(); root.querySelector<HTMLInputElement>("#wClave")?.focus(); } }));
  $$("[data-wkey-cancelar]", b => (b.onclick = () => { const cur = o.wiz(); if (cur) { cur.cambiarClave = false; cur.claveMsg = undefined; o.setWiz(cur); o.rerender(); } }));
  const crear = (cur: Wiz) => {
    const t = cur.tipo, name = cur.name || NOMBRE[t];
    cur.nombreMsg = undefined;
    if (t === "cli") { const parts = cur.bin.split(/\s+/).filter(Boolean); if (!parts.length) { o.toast("Escribe el ejecutable", "warn"); claveEnEspera = undefined; return; } cur.creando = true; o.setWiz(cur); o.post({ type: "conn:add", conn: { name, type: "cli", cli: "custom", bin: parts[0], args: parts.slice(1) } }); }
    else if (t === "imagelocal") {
      const sd = cur.sd ?? SD_VACIO;
      if (!sd.exe || !sd.model || !sd.llm || !sd.vae) { cur.nombreMsg = "Faltan rutas: el programa sd-cli, el modelo de difusión, el modelo de texto y el VAE son obligatorios."; o.setWiz(cur); o.rerender(); return; }
      cur.creando = true; o.setWiz(cur);
      o.post({ type: "conn:add", conn: { name, type: "cloud", kind: "imagelocal", local: true, imagenLocal: { exe: sd.exe, model: sd.model, llm: sd.llm, vae: sd.vae, ...(sd.server ? { server: sd.server } : {}) } } });
    }
    else if (esCli(t)) { cur.creando = true; o.setWiz(cur); o.post({ type: "conn:add", conn: { name, type: "cli", cli: t as "claude" | "codex" | "kiro" } }); }
    else {
      const model = cur.model || { anthropic: "claude-sonnet-5-5", openai: "gpt-4o-mini", ollama: "", image: "gpt-image-1", voice: "gpt-4o-mini-tts", elevenlabs: "eleven_multilingual_v2" }[t] || undefined;
      const url = cur.url || (t === "ollama" ? "http://localhost:11434/v1" : t === "localopenai" ? "http://127.0.0.1:1234/v1" : "https://api.openai.com/v1");
      cur.creando = true; o.setWiz(cur);
      o.post({ type: "conn:add", conn: { name, type: "cloud", provider: t === "anthropic" ? "anthropic" : t === "elevenlabs" ? "elevenlabs" : "openai",
        ...(t === "image" ? { kind: "image" as const } : t === "elevenlabs" ? { kind: "elevenlabs" as const, voice: cur.voice } : t === "voice" ? { kind: "voice" as const, voice: cur.voice || "alloy" } : {}),
        ...(t === "ollama" ? { ollama: true } : t === "localopenai" ? { local: true } : {}), ...(model ? { model } : {}), ...(t === "anthropic" || t === "elevenlabs" ? {} : { baseUrl: url }) } });
    }
    o.rerender();
  };
  const guardarClave = (b: HTMLElement) => {
    const cur = o.wiz(); if (!cur) return;
    const inp = root.querySelector<HTMLInputElement>("#wClave"), v = (inp?.value ?? "").trim();
    if (!v) { msgClave("Escribe la clave antes de guardar."); inp?.focus(); return; }
    if (/[\r\n]/.test(v)) { msgClave("La clave no puede tener saltos de línea: cópiala de nuevo, solo la clave."); inp?.focus(); return; }
    msgClave("");
    if (!cur.id) {                                                    // la conexión aún no existe: se crea ahora y la clave se guarda al crearla (nunca queda sin efecto)
      if (cur.creando) o.toast("Se está creando la conexión: la clave se guarda en cuanto termine.", "info"); else crear(cur);
      claveEnEspera = v; if (inp) inp.value = ""; return;
    }
    if (o.run("wiz:key:" + cur.id, "guardar la clave", b, { type: "conn:keySave", id: cur.id, key: v })) { if (inp) { inp.value = ""; inp.type = "password"; } }   // se envía y se olvida: el campo queda vacío
  };
  $$("[data-wkeysave]", b => (b.onclick = () => guardarClave(b)));
  $$("#wClave", i => (i.onkeydown = e => { if ((e as KeyboardEvent).key === "Enter") { e.preventDefault(); const b = root.querySelector<HTMLElement>("[data-wkeysave]"); if (b) guardarClave(b); } }));
  $$("[data-wcreate]", b => (b.onclick = () => crear(keep()!)));
}

/** Una clave escrita antes de que la conexión existiera: espera en memoria (solo ese instante) y se manda al host apenas se crea. */
let claveEnEspera: string | undefined;
export const tomarClaveEnEspera = (): string | undefined => { const k = claveEnEspera; claveEnEspera = undefined; return k; };
/** El host no pudo crear la conexión: el asistente sale de «Creando…» y dice por qué. */
export function conexionFallo(w: Wiz | null, error: string): Wiz | null { claveEnEspera = undefined; return w ? { ...w, creando: false, claveMsg: undefined, step: 2, nombreMsg: error } as Wiz : w; }
/** El asistente avanza al paso 3 cuando el host avisa que la conexión quedó creada. */
export function conexionCreada(w: Wiz | null, id: string): Wiz | null { if (!w || !w.creando) return w; return { ...w, id, creando: false, step: 3 }; }
