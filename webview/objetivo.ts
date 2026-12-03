/**
 * Sección «Objetivo» del panel del bot (modo Objetivo, 0.19.0; 0.21.0: bot que construye su plantilla, persistencia, necesidades y herramientas propias).
 * Muestra: qué intenta ahora, hitos, enfoques ya probados, lo que necesita de la persona (con sus botones), herramientas creadas (con su código y «Revocar»),
 * gasto acumulado y los botones Pausar / Seguir / Detener / Cambiar de enfoque. Solo estilos con variables del tema; todo texto va escapado.
 */
import type { AlCumplir, Bot, FromWebview, Goal, GoalEstado, GoalHerramienta, GoalModo, GoalModoFlujo, GoalRevisor, GoalVuelta } from "../src/types";
import { fmtCost, fmtDate, fmtMs, fmtTokens } from "./inspector";

/** Las conexiones de IA que se pueden elegir como juez (id, nombre, modelos). */
export interface ConnOpt { id: string; name: string; models?: Array<{ id: string; label?: string }> }
import { normGoalModo } from "../src/types";
import { goalCanResume, goalDraftSeed } from "../src/agent/goalControls";
import { renderPedir } from "./pedirDatos";
import { limpiarPara, TXT_EN_PROCESO, avanceObjetivo, pasoDesaparecer, caminosActivos, estadoCaminos, normPoliticas, plantillaAModoFlujo } from "../src/agent/objetivoRutas";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export interface GoalDraft { text: string; crit: string; modo: GoalModo; max: number; sinTope: boolean; horas: number; usd: number; llam: number; abrir: boolean; abrirTocado: boolean; ans: string; rethink: string; revisor: GoalRevisor; juezConn: string; juezModel: string; menores: boolean; caminos: number; respConn: string; respModel: string; escalarAutomatico: boolean; alCumplir: AlCumplir; avisarA: string; recordarHoras: number; nombre: string; plan: GoalModoFlujo }
const drafts = new Map<string, GoalDraft>();
const draftOf = (b: Bot): GoalDraft => {
  let d = drafts.get(b.id);
  if (!d) {
    const g = b.goal, pol = normPoliticas(g?.politicas), seed = goalDraftSeed(g);
    d = { ...seed, modo: normGoalModo(g?.modo), max: g && g.maxVueltas > 0 ? g.maxVueltas : 8, sinTope: g?.maxVueltas === 0, horas: g?.tiempoMin === undefined ? 12 : Math.round((g.tiempoMin / 60) * 100) / 100, usd: g?.maxUsd ?? 0, llam: g?.maxLlamadas ?? 400, abrir: g?.seguirAlAbrir ?? false, abrirTocado: g?.seguirAlAbrir !== undefined, ans: "", rethink: "", revisor: g?.revisionCodigo ?? "humano", juezConn: g?.juez?.connection ?? "", juezModel: g?.juez?.model ?? "", menores: g?.politicas ? pol.decideMenores === true : true, caminos: pol.maxCaminos!, respConn: pol.respaldos?.[0]?.connection ?? "", respModel: pol.respaldos?.[0]?.model ?? "", escalarAutomatico: pol.escalarAutomatico === true, alCumplir: pol.alCumplir ?? "preguntar", avisarA: pol.avisarA ?? "", recordarHoras: pol.recordarHoras ?? 0, nombre: pol.nombrePlantilla ?? "", plan: plantillaAModoFlujo(g?.plantillaModo) ?? "reemplaza" };
    drafts.set(b.id, d);
  }
  return d;
};

export const ESTADO_TXT: Record<GoalEstado, string> = { inactivo: "Sin objetivo", trabajando: TXT_EN_PROCESO, esperando: "Esperando", pausado: "En pausa", cumplido: "Objetivo cumplido", imposible: "No se puede", detenido: "Detenido", agotado: "Se agotó" };
const VEREDICTO_TXT: Record<string, string> = { pendiente: "en curso", seguir: "siguió", cumplido: "cumplido", imposible: "imposible", pregunta: "preguntó", invalido: "flujo inválido", rechazado: "rechazado", detenido: "detenido", replanteo: "replanteo", repetido: "repitió el flujo" };
const MODO_TXT: Record<GoalModo, string> = { guiado: "Guiado: apruebo cada vuelta", autonomo: "Autónomo: solo pregunta si envía a terceros", herramientas: "Autónomo y puede proponer herramientas propias (todo código se revisa)" };
type GoalTab = "objetivo" | "progreso" | "historico";
const tabs = new Map<string, GoalTab>();
const AL_TXT: Record<AlCumplir, { corto: string; largo: string }> = {
  preguntar: { corto: "Preguntarme al cumplirse", largo: "Al cumplirse, una tarjeta en el panel del bot te deja elegir: dejarlo como plantilla, solo esta vez o que desaparezca." },
  plantilla: { corto: "Dejarlo como plantilla y mantener el bot", largo: "El flujo con que se cumplió pasa a plantilla reutilizable y el bot se queda con ella." },
  unica: { corto: "Solo esta vez: el bot queda libre", largo: "Lo hace una vez; el bot vuelve a lo que tenía. El flujo queda como borrador por si después lo quieres como plantilla." },
  desaparecer: { corto: "Que el bot desaparezca", largo: "Al cumplirse el bot se va, como un Meeseeks. Su resultado queda en «Bots que ya cumplieron»." },
};
const FLUJO_TXT: Array<{ v: GoalModoFlujo; t: string; d: string }> = [
  { v: "reemplaza", t: "Reemplazar el flujo", d: "Parte de cero; el flujo actual no se borra y puedes volver a él." },
  { v: "modifica", t: "Modificar el flujo actual", d: "La IA recibe el flujo completo y lo cambia (versiones nuevas del mismo flujo)." },
  { v: "agrega", t: "Agregar una parte al flujo", d: "La IA conserva todos los pasos actuales y añade los nuevos; si falta alguno, se rechaza." },
];
const gastoTxt = (g: Goal) => { const n = (g.descartadas ?? 0) + g.vueltas.length; return `${n} vuelta${n === 1 ? "" : "s"} · ${g.usd !== undefined ? "US$ " + g.usd.toFixed(6) : "costo no informado"} · ${nf(g.llamadas ?? 0)} llamada(s)`; };
const fechaTxt = (g: Goal) => { const f = g.endedAt || g.startedAt; return f ? new Date(f).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }) : "sin fecha"; };
const pillOf = (e: GoalEstado) => (e === "trabajando" ? "run" : e === "esperando" || e === "pausado" ? "sleep" : e === "cumplido" ? "ok" : e === "inactivo" ? "" : "err");
export const goalBusy = (g?: Goal) => g?.estado === "trabajando";
export const goalActive = (g?: Goal) => g?.estado === "trabajando" || g?.estado === "esperando" || g?.estado === "pausado";
const nf = (n: number) => n.toLocaleString("es-CL");
const horasTxt = (min: number | undefined) => (min === 0 ? "sin límite" : min === undefined ? "12 h" : min >= 60 ? `${Math.round((min / 60) * 10) / 10} h` : `${Math.round(min)} min`);
const enTxt = (iso: string | undefined) => { const s = iso ? Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000)) : 0; return s >= 90 ? `${Math.round(s / 60)} min` : `${s} s`; };

/** La insignia que se ve sobre el bot en la pradera (null = se muestra el estado de siempre). */
export function goalBadge(g?: Goal): { text: string; cls: string } | null {
  if (!g) return null;
  const n = (g.descartadas ?? 0) + g.vueltas.length;
  switch (g.estado) {
    case "trabajando": return { text: `${TXT_EN_PROCESO} · ${g.proximaEn ? `esperando la vuelta ${n + 1}` : avanceObjetivo(g).texto}`, cls: "run" };
    case "esperando": return { text: g.esperaTipo === "cuenta" ? "Objetivo · falta una cuenta" : g.esperaTipo === "sesion" ? "Objetivo · inicia sesión" : g.esperaTipo === "navegador" ? "Objetivo · te necesita en el navegador" : g.esperaTipo === "codigo" ? "Objetivo · aprueba código" : "Objetivo · te pregunta", cls: "sleep" };
    case "pausado": return { text: "Objetivo en pausa", cls: "sleep" };
    case "agotado": case "imposible": return { text: g.estado === "agotado" ? "Objetivo agotado" : "Objetivo imposible", cls: "err" };
    default: return null;
  }
}

function vueltaHtml(v: GoalVuelta): string {
  const cls = v.veredicto === "cumplido" ? "ok" : v.veredicto === "seguir" && v.ok === false ? "bad" : v.veredicto === "pendiente" ? "run" : ["invalido", "rechazado", "imposible", "detenido", "repetido"].includes(v.veredicto) ? "bad" : "";
  const res = v.ejecutada ? (v.ok ? "ejecutó bien" : "ejecutó con error") : "sin ejecutar";
  return `<details class="gv ${cls}"><summary><i class="dot ${cls === "ok" ? "ok" : cls === "bad" ? "bad" : ""}"></i><b>Vuelta ${v.n}</b><span>${esc(VEREDICTO_TXT[v.veredicto] ?? v.veredicto)} · ${res}</span></summary>
    <div class="gvb"><div class="gplan">${esc(v.plan)}</div>${v.motivo ? `<p><b>Motivo:</b> ${esc(v.motivo)}</p>` : ""}${v.evidencia ? `<p><b>Evidencia:</b> ${esc(v.evidencia)}</p>` : ""}${v.resultado ? `<pre>${esc(v.resultado.length > 900 ? v.resultado.slice(0, 900) + "\n…" : v.resultado)}</pre>` : ""}</div></details>`;
}
function toolHtml(h: GoalHerramienta): string {
  return `<details class="gv ${h.revocada ? "bad" : ""}"><summary><i class="dot ${h.revocada ? "bad" : "ok"}"></i><b>${esc(h.nombre)}</b><span>${esc(h.lang)}${h.revocada ? " · revocada" : h.aprobadaPor ? " · aprobada por " + esc(h.aprobadaPor) : " · sin revisión"}${h.red ? " · toca red: siempre la decide una persona" : ""}${h.usos ? " · " + h.usos + " uso(s)" : ""}</span></summary>
    <div class="gvb">${h.descripcion ? `<p>${esc(h.descripcion)}</p>` : ""}<pre>${esc(h.code.length > 2000 ? h.code.slice(0, 2000) + "\n…" : h.code)}</pre>${h.revocada ? "" : `<button class="btn sm" data-gtool="${esc(h.id)}">Revocar</button>`}</div></details>`;
}

/**
 * 0.37.19: la tarjeta «Necesita de ti» de una cuenta o conexión. Nunca es un callejón: además de ir a crearla, la persona puede USAR lo que ya hay en el equipo (una CLI con su perfil,
 * solo nombres) o RESPONDERLE al bot con texto libre; en los dos casos el objetivo sigue solo, sin crear nada. El motivo sale UNA vez.
 */
export function cuentaHtml(g: Goal, ans = ""): string {
  const n = g.necesidad, para = limpiarPara(n?.para), ops = n?.opciones ?? [];
  const usar = ops.length ? `<div class="irow"><label class="ilabel">Usar lo que ya tengo en el equipo<select id="gEquipo" aria-label="Lo que ya hay en el equipo">${ops.map((o, i) => `<option value="${i}">${esc(o.perfil ? `${o.cli} · ${o.perfil}` : o.cli)}</option>`).join("")}</select></label><button class="btn sm pri" id="gUsarEquipo">Usar esto y seguir</button></div>` : "";
  return `<div class="gask"><p><b>Necesita de ti:</b> ${n?.tipo === "conexion" ? "una conexión" : "una cuenta"} de <b>${esc(n?.servicio ?? "un servicio")}</b>${para ? ` (${esc(para)})` : ""}. Créala en Tools y MCP; la llave la escribes tú, la IA no la ve. Al crearla, el objetivo sigue solo.</p>
    <div class="irow"><button class="btn sm pri" id="gAcct">Ir a Tools y MCP</button><button class="btn sm" id="gContinue">Ya la creé, seguir</button></div>${usar}
    <div class="irow"><input id="gAns" placeholder="Responder al bot… (ej. usa el perfil sandbox de la CLI de AWS)" value="${esc(ans)}" spellcheck="false" aria-label="Responder al bot sin crear la cuenta"><button class="btn sm" id="gAnswer">Responder</button></div></div>`;
}

export function objetivoHtml(b: Bot, conns: ConnOpt[] = []): string {
  const g = b.goal, d = draftOf(b), busy = goalBusy(g), act = goalActive(g);
  const n = g ? (g.descartadas ?? 0) + g.vueltas.length : 0;
  const motivo = g?.motivo && !(g.estado === "esperando" && g.esperaTipo === "cuenta") ? `<p>${esc(g.motivo)}</p>` : "";   // 0.37.19: la tarjeta «Necesita de ti» ya dice lo mismo: no se repite arriba
  const ahora = g && g.estado === "trabajando" ? `<p class="gnow"><b>Ahora:</b> ${esc(g.actual ?? `vuelta ${n + 1}`)}${g.proximaEn ? ` · próxima vuelta en <span data-gprox="${esc(g.proximaEn)}">${esc(enTxt(g.proximaEn))}</span>` : ""}</p>` : "";
  const av = g ? avanceObjetivo(g) : undefined, barra = g?.estado === "trabajando" && av && av.total > 0 ? `<progress class="gbar" max="${av.total}" value="${av.hechos}" aria-label="Avance del objetivo: ${esc(av.texto)}"></progress>` : "";
  const head = g && g.estado !== "inactivo" ? `<div class="gstate ${pillOf(g.estado)}"><span class="pill ${pillOf(g.estado)}">${esc(ESTADO_TXT[g.estado])}${g.estado === "trabajando" ? ` · ${esc(avanceObjetivo(g).texto)}` : ""}</span>${barra}${ahora}${motivo}</div>` : "";
  const nec = g?.estado === "esperando" && g.esperaTipo === "pregunta"
    ? g.pedir ? `<div class="gask"><p><b>${esc(b.name)} necesita unos datos:</b> ${esc(g.pregunta ?? "")}</p><div id="gPedir"></div></div>`
    : `<div class="gask"><p><b>${esc(b.name)} pregunta:</b> ${esc(g.pregunta ?? "")}</p><div class="irow"><input id="gAns" placeholder="Tu respuesta" value="${esc(d.ans)}" spellcheck="false" aria-label="Respuesta"><button class="btn sm pri" id="gAnswer">Responder</button></div></div>`
    : g?.estado === "esperando" && g.esperaTipo === "codigo"
      ? `<div class="gask"><p>Hay código esperando tu revisión (nada se ejecuta sin tu aprobación). Verás el código completo, lo que dice su autor${g.revisionCodigo === "juez" ? " y lo que opinó el juez" : ""}. Apruébalo o recházalo (con motivo): el objetivo sigue solo.</p><div class="irow"><button class="btn sm pri" id="gCode">Revisar código</button><button class="btn sm" id="gResume">Ya lo decidí, seguir</button></div></div>`
      : g?.estado === "esperando" && g.esperaTipo === "cuenta"
        ? cuentaHtml(g, d.ans)
        : g?.estado === "esperando" && g.esperaTipo === "navegador"
          ? g.persona?.tipo === "pestana"
            ? `<div class="gask"><p>Comparte la lectura de <b>${esc(g.persona.host ?? "la página")}</b> con ${esc(b.name)}. Puedes usar tu pestaña con la sesión iniciada.</p><button class="btn sm pri" id="gLoginNav">Compartir desde mi navegador</button></div>`
            : `<div class="gask"><p><b>Te necesita en el navegador.</b> Tú decides; el bot no escribe claves ni acepta nada por ti.</p><div class="irow">${g.persona?.tipo === "permiso_perfil" ? `<button class="btn sm pri" id="gPerfilOk">Permitir este perfil</button>` : `<button class="btn sm pri" id="gLoginNav">Iniciar sesión yo</button>`}${g.persona?.tipo === "sso" && g.persona.host ? `<button class="btn sm" id="gDomOk">Permitir ${esc(g.persona.host)}</button>` : ""}<button class="btn sm" id="gContinue">Seguir sin esto</button></div></div>`
        : g?.estado === "esperando" && g.esperaTipo === "sesion"
          ? `<div class="gask"><p>La sesión de la conexión de IA venció. Inicia sesión y el objetivo sigue desde la última vuelta guardada.</p><div class="irow"><button class="btn sm pri" id="gLogin">Iniciar sesión</button><button class="btn sm" id="gContinue">Ya inicié, seguir</button></div></div>` : "";
  const cont = g && goalCanResume(g)
    ? `<div class="gask"><p>${g.estado === "detenido" ? "El objetivo quedó detenido. Puedes retomar la vuelta pendiente desde su checkpoint seguro." : g.estado === "pausado" ? "El objetivo está en pausa; lo avanzado se conserva." : "Puedes retomarlo desde donde quedó."} Ajusta los frenos si hace falta:</p>
        <div class="irow"><label class="ilabel">Tiempo (h)<input id="gHorasC" type="number" min="0" step="0.5" value="${d.horas}" aria-label="Tiempo máximo en horas, 0 = sin límite"></label><label class="ilabel">Costo US$<input id="gUsdC" type="number" min="0" step="0.5" value="${d.usd}" aria-label="Tope de costo en dólares, 0 = sin tope"></label><label class="ilabel">Llamadas<input id="gLlamC" type="number" min="0" step="10" value="${d.llam}" aria-label="Tope de llamadas a la IA, 0 = sin tope"></label></div>
        <div class="irow"><button class="btn sm pri" id="gContinue">${g.estado === "detenido" ? "Retomar checkpoint" : "Seguir"}</button></div></div>` : "";
  const prom = g?.estado === "cumplido" ? (g.plantillaCreada ? `<p class="gnote">Quedó como plantilla reutilizable.</p>` : `<div class="gask"><p>¿Lo quieres repetir? Conviértelo en plantilla para usarlo en cualquier bot.</p><div class="irow"><input id="gPromNom" placeholder="Nombre de la plantilla" maxlength="60" value="${esc(d.nombre)}" aria-label="Nombre de la plantilla" spellcheck="false"><button class="btn sm pri" id="gProm">Guardar como plantilla</button></div></div>`) : "";
  const cams = g ? caminosActivos(g) : [], camEst = g ? estadoCaminos(g) : undefined;
  const caminos = cams.length ? `<details class="gsec" open><summary class="ihead">Caminos que no sirvieron (${camEst!.distintos} de ${camEst!.limite})<small>no los repite</small></summary><ul class="gen">${cams.slice().reverse().map(c => `<li><b>${esc(c.plan)}</b> · ${c.veces} ${c.veces === 1 ? "intento" : "intentos"}<br><span>${esc(c.porque)}</span></li>`).join("")}</ul></details>` : "";
  const decs = g?.decisiones?.length ? `<details class="gsec"><summary class="ihead">Lo que decidió solo (${g.decisiones.length})</summary><ul class="gen">${g.decisiones.map(x => `<li><b>${esc(x.que)}:</b> ${esc(x.valor)}${x.porque ? `<br><span>${esc(x.porque)}</span>` : ""}</li>`).join("")}</ul></details>` : "";
  const modelos = g?.cambiosModelo?.length ? `<details class="gsec"><summary class="ihead">Cambios de modelo (${g.cambiosModelo.length})</summary><ul class="gen">${g.cambiosModelo.map(x => `<li>Vuelta ${x.n}: ${esc(x.de)} → <b>${esc(x.a)}</b> <span>${x.por === "caida" ? "se cayó" : "se quedó pillado"}</span></li>`).join("")}</ul></details>` : "";
  const hitos = g?.hitos?.length ? `<div class="gsec"><div class="ihead">Hitos<small>el plan de replanteo, paso a paso</small></div><ol class="ghit">${g.hitos.map((h, i) => `<li class="${h.hecho ? "done" : i === (g.hitoActual ?? 0) ? "cur" : ""}">${esc(h.texto)}</li>`).join("")}</ol></div>` : "";
  const enf = g?.enfoques?.length ? `<details class="gsec"><summary class="ihead">Enfoques ya probados (${g.enfoques.length})<small>por qué falló cada uno</small></summary><ul class="gen">${g.enfoques.slice().reverse().map(e => `<li><b>Vuelta ${e.n}:</b> ${esc(e.texto)}<br><span>${esc(e.porque)}</span></li>`).join("")}</ul></details>` : "";
  const mem = g?.memoria?.length ? `<details class="gsec"><summary class="ihead">Lo que aprendió (${g.memoria.length})</summary><ul class="gen">${g.memoria.map(m => `<li>${esc(m)}</li>`).join("")}</ul></details>` : "";
  const tools = g?.herramientas?.length ? `<div class="gsec"><div class="ihead">Herramientas creadas<small>código visible; puedes revocarlas</small></div>${g.herramientas.map(toolHtml).join("")}</div>` : "";
  const avs = g?.avisos?.length ? `<details class="gsec"><summary class="ihead">Avisos enviados (${g.avisos.length})<small>WhatsApp o correo: enviado o falló</small></summary><ul class="gen">${g.avisos.slice().reverse().map(a => `<li><b>${a.tipo === "recordatorio" ? "recordatorio" : "aviso"}</b> · ${a.ok ? "enviado" : "falló"} · ${esc(a.canal ?? "—")} <span>${esc(a.at.slice(0, 16).replace("T", " "))}${a.error ? " · " + esc(a.error) : ""}</span></li>`).join("")}</ul></details>` : "";
  const rev = g?.revisiones?.length ? `<details class="gsec"><summary class="ihead">Revisiones de código (${g.revisiones.length})<small>quién, veredicto y motivo</small></summary><ul class="gen">${g.revisiones.slice().reverse().slice(0, 30).map(r => `<li><b>${esc(r.quien === "juez" ? r.via ?? "juez" : "persona")}</b> · ${esc(r.veredicto)} · ${esc(r.herramienta ?? "")} <span>${esc(r.huella.slice(0, 10))} · ${esc(r.at.slice(0, 16).replace("T", " "))}${r.motivo ? " · " + esc(r.motivo) : ""}${r.riesgos?.length ? " · riesgos: " + esc(r.riesgos.join("; ")) : ""}</span></li>`).join("")}</ul></details>` : "";
  const gj = g?.gastoJuez ? ` · del juez: ${nf(g.gastoJuez.llamadas)} llamada(s), tokens ${g.gastoJuez.tokIn !== undefined || g.gastoJuez.tokOut !== undefined ? nf(g.gastoJuez.tokIn ?? 0) + "/" + nf(g.gastoJuez.tokOut ?? 0) : "no informado"}, costo ${g.gastoJuez.usd !== undefined ? "US$ " + g.gastoJuez.usd.toFixed(6) : "no informado"}` : "";
  const gasto = g && (g.llamadas || n) ? `<p class="gspend"><b>Gasto:</b> ${nf(n)} vuelta(s) · ${nf(g.llamadas ?? 0)} llamada(s) a la IA · tokens: ${g.tokIn !== undefined || g.tokOut !== undefined ? `${nf(g.tokIn ?? 0)} entrada / ${nf(g.tokOut ?? 0)} salida` : "no informado"} · costo: ${g.usd !== undefined ? "US$ " + g.usd.toFixed(6) : "no informado"} · tiempo activo: ${horasTxt(Math.round((g.msUsados ?? 0) / 60000))} · frenos: ${g.maxVueltas > 0 ? g.maxVueltas + " vueltas" : "sin tope de vueltas"}, ${horasTxt(g.tiempoMin)}${g.maxUsd ? ", US$ " + g.maxUsd : ""}${g.maxLlamadas ? ", " + nf(g.maxLlamadas) + " llamadas" : ""}${gj}</p>` : "";
  const ctl = g?.estado === "trabajando" || g?.estado === "esperando"
    ? `<div class="irow"><button class="btn sm" id="gPause">Pausar</button><button class="btn sm" id="gStop">Detener</button></div>`
    : g?.estado === "pausado" ? `<div class="irow"><button class="btn sm" id="gStop">Detener</button></div>` : "";
  const rethink = g && g.estado !== "inactivo" && g.estado !== "cumplido"
    ? `<details class="gsec"><summary class="ihead">Cambiar de enfoque<small>fuerza un replanteo con tu indicación</small></summary><label class="irow col"><textarea id="gRethink" rows="2" maxlength="1500" placeholder="Ej: no uses la web, usa el archivo que ya tengo en ~/Pradera" spellcheck="false">${esc(d.rethink)}</textarea></label><div class="irow"><button class="btn sm" id="gRethinkGo">Cambiar de enfoque</button></div></details>` : "";
  const back = g?.plantillaAnterior && b.template && (b.template.id !== g.plantillaAnterior.id || b.template.version !== g.plantillaAnterior.version) ? `<div class="irow"><button class="btn sm" id="gBack">Volver a la plantilla anterior</button></div>` : "";
  const sinPlantilla = !b.template && !act ? `<p class="gnote">La plantilla es lo que ${esc(b.name)} repite; el objetivo es algo que debe lograr. Dale uno y arma solo cómo hacerlo.</p>` : b.template && !act ? `<p class="gnote">La plantilla es lo que ${esc(b.name)} repite; el objetivo es algo que debe lograr aparte.</p>` : "";
  const opsConn = (sel: string) => `<option value="">Ninguno</option>${conns.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("")}`;
  const opsModel = (cn: string, sel: string) => `<option value="">El de la conexión</option>${(conns.find(c => c.id === cn)?.models ?? []).map(m => `<option value="${esc(m.id)}" ${m.id === sel ? "selected" : ""}>${esc(m.label || m.id)}</option>`).join("")}`;
  const dis = act ? "disabled" : "";
  const al = d.alCumplir, alOps = (Object.keys(AL_TXT) as AlCumplir[]).map(k => `<option value="${k}" ${al === k ? "selected" : ""}>${esc(AL_TXT[k].corto)}</option>`).join("");
  const flujoHtml = b.template ? `<fieldset class="gmodos" ${dis}><legend class="ilabel">Qué hago con el flujo que ya tiene ${esc(b.name)}<small>el objetivo anterior queda en el histórico</small></legend>${FLUJO_TXT.map(m => `<label class="gmodo"><input type="radio" name="gFlujo" value="${m.v}" ${d.plan === m.v ? "checked" : ""} ${dis}><span><b>${esc(m.t)}</b><small>${esc(m.d)}</small></span></label>`).join("")}</fieldset>` : "";
  const planHtml = `${flujoHtml}<div class="irow"><label class="ilabel">Cuando lo logre<select id="gAl" ${dis}>${alOps}</select></label></div><p class="gnote" id="gAlTxt">${esc(AL_TXT[al].largo)}</p>`;
  const polHtml = `<details class="gsec"><summary class="ihead">Cómo decide<small>libertad, caminos y modelos de este objetivo</small></summary>
    <div class="irow"><label class="ilabel gchk"><input id="gMenores" type="checkbox" ${d.menores ? "checked" : ""} ${dis}>Decide los datos menores (un nombre, una descripción)</label></div><p class="gnote">Plata, credenciales, términos y lo irreversible siempre te los pregunta.</p>
    <div class="irow"><label class="ilabel" style="max-width:150px">Caminos a probar<input id="gCaminos" type="number" min="1" max="20" value="${d.caminos}" ${dis}></label></div>
    <div class="irow"><label class="ilabel">Si el modelo se cae<select id="gRespC" data-m="gRespM" ${dis}>${opsConn(d.respConn)}</select></label><label class="ilabel">Modelo<select id="gRespM" ${dis}>${opsModel(d.respConn, d.respModel)}</select></label></div>
    <div class="irow"><label class="ilabel">Avisarme por WhatsApp o correo<input id="gAvisarA" type="text" maxlength="120" value="${esc(d.avisarA)}" placeholder="+56912345678 o yo@correo.cl" spellcheck="false" ${dis}></label><label class="ilabel" style="max-width:150px">Recordar a las (horas)<input id="gRecordar" type="number" min="0" max="168" step="0.5" value="${d.recordarHoras}" ${dis}></label></div><p class="gnote">Cuando este objetivo se quede esperándote (una pregunta, aprobar algo o un dato que solo tú tienes) te avisa una vez con el nombre del bot, la meta y qué pide; para responder abres Pradera. Vacío = solo el panel. Si pones horas, manda un único recordatorio si sigue esperando (0 = ninguno). Usa los canales de «Tools y MCP → Canales de aviso»; si el envío falla el objetivo sigue esperando igual y el fallo queda en «Avisos enviados».</p>
    <div class="irow"><label class="ilabel gchk"><input id="gEscAuto" type="checkbox" ${d.escalarAutomatico ? "checked" : ""} ${dis}>Autorizar escalada automática desde el tercer fallo</label></div><p class="gnote">Sube por Luna → Terra → Sol → Astra solo dentro del engine de origen y entre modelos superiores que existan en su catálogo. Los respaldos por fallas de infraestructura se eligen por separado y no habilitan esta escalada.</p></details>`;
  const cj = conns.find(c => c.id === d.juezConn), mismo = d.revisor === "juez" && d.juezConn === b.engine && (!d.juezModel || !b.engineModel || d.juezModel === b.engineModel);
  const modelsData = esc(JSON.stringify(Object.fromEntries(conns.map(c => [c.id, (c.models ?? []).map(m => [m.id, m.label || m.id])]))));
  const juezHtml = `<div id="gJBox" data-models="${modelsData}" ${d.revisor === "juez" ? "" : "hidden"}><div class="irow"><label class="ilabel">Conexión del juez<select id="gJConn" ${act ? "disabled" : ""}><option value="">Elige una…</option>${conns.map(c => `<option value="${esc(c.id)}" ${c.id === d.juezConn ? "selected" : ""}>${esc(c.name)}${c.id === b.engine ? " (la del bot)" : ""}</option>`).join("")}</select></label><label class="ilabel">Modelo<select id="gJModel" ${act ? "disabled" : ""}><option value="">El de la conexión</option>${(cj?.models ?? []).map(m => `<option value="${esc(m.id)}" ${m.id === d.juezModel ? "selected" : ""}>${esc(m.label || m.id)}</option>`).join("")}</select></label></div>
    <p class="gnote">Recomendado: una conexión o un modelo DISTINTO al del bot que escribe el código. El juez reduce el riesgo pero NO es un aislamiento: el intérprete de JavaScript no corta la red, y el código que toque la red, lo dudoso o lo que no sea JavaScript lo decide siempre una persona.</p>${mismo || g?.avisoJuez ? `<p class="gnote gwarn">${esc(g?.avisoJuez ?? "Aviso: el juez usa la misma conexión y modelo que el bot que escribe el código. Se permite, pero revisa peor.")}</p>` : ""}</div>`;
  const form = `<label class="irow col"><span class="ilabel">Meta<small>qué quieres lograr</small></span><textarea id="gText" rows="3" maxlength="4000" ${act ? "disabled" : ""} placeholder="Ej: Toma el título de las 5 últimas noticias de ejemplo.cl y déjalas en ~/Pradera/noticias.txt" spellcheck="false">${esc(d.text)}</textarea></label>
    <label class="irow col"><span class="ilabel">Criterio de éxito<small>opcional: cómo sabrás que está bien</small></span><textarea id="gCrit" rows="2" maxlength="2000" ${act ? "disabled" : ""} placeholder="Ej: el archivo existe y tiene 5 líneas" spellcheck="false">${esc(d.crit)}</textarea></label>
    <div class="irow"><label class="ilabel">Autonomía<select id="gModo" ${act ? "disabled" : ""}>${(["autonomo", "guiado", "herramientas"] as GoalModo[]).map(m => `<option value="${m}" ${d.modo === m ? "selected" : ""}>${esc(MODO_TXT[m])}</option>`).join("")}</select></label></div>
    <div class="irow"><label class="ilabel">Quién aprueba el código<select id="gRev" ${act ? "disabled" : ""}><option value="humano" ${d.revisor === "humano" ? "selected" : ""}>Una persona (yo), siempre</option><option value="juez" ${d.revisor === "juez" ? "selected" : ""}>Un juez (otra IA) y yo en lo dudoso</option></select></label></div>
    ${juezHtml}
    ${planHtml}
    ${polHtml}
    <div class="irow"><label class="ilabel" style="max-width:110px">Vueltas<input id="gMax" type="number" min="1" value="${d.max}" ${act || d.sinTope ? "disabled" : ""} aria-label="Tope de vueltas"></label>
      <label class="ilabel gchk"><input id="gSin" type="checkbox" ${d.sinTope ? "checked" : ""} ${act ? "disabled" : ""}>Sin tope (sigue hasta lograrlo)</label></div>
    <div class="irow"><label class="ilabel">Tiempo (h)<input id="gHoras" type="number" min="0" step="0.5" value="${d.horas}" ${act ? "disabled" : ""} aria-label="Tiempo máximo en horas, 0 = sin límite"></label>
      <label class="ilabel">Costo US$<input id="gUsd" type="number" min="0" step="0.5" value="${d.usd}" ${act ? "disabled" : ""} aria-label="Tope de costo en dólares, 0 = sin tope"></label>
      <label class="ilabel">Llamadas<input id="gLlam" type="number" min="0" step="10" value="${d.llam}" ${act ? "disabled" : ""} aria-label="Tope de llamadas a la IA, 0 = sin tope"></label></div>
    <div class="irow"><label class="ilabel gchk"><input id="gAbrir" type="checkbox" ${(d.abrirTocado ? d.abrir : d.sinTope) ? "checked" : ""} ${act ? "disabled" : ""}>Seguir al abrir VS Code si estaba trabajando</label></div>
    <div class="irow">${g && ["esperando", "pausado", "cumplido", "imposible", "detenido", "agotado"].includes(g.estado) ? `<button class="btn sm" id="gNew">${["esperando", "pausado"].includes(g.estado) ? "Detener y empezar de cero" : "Editar esta meta"}</button>` : ""}<button class="btn sm pri" id="gGo" ${act ? "disabled" : ""}>${busy ? "Trabajando…" : g?.estado === "detenido" ? "Empezar de cero" : "Cumplir objetivo"}</button></div>`;
  const actividad = (meta: Goal | undefined): string => {
    if (!meta) return "";
    const actividad = meta.actividad ?? [], gastoCards = meta.gastoPlantillas;
    const filas = actividad.slice().reverse().map(p => {
      const tin = p.tokens?.input === undefined ? undefined : p.tokens.input + (p.tokens.cacheRead ?? 0) + (p.tokens.cacheWrite ?? 0);
      const uso = p.skills?.length ? "<p>Skills cargadas · " + esc(p.skills.join(", ")) + "</p>" : "";
      const tools = p.herramientas?.length ? "<ul>" + p.herramientas.map(h => "<li>" + esc(h.nombre) + (h.comando ? " · <code>" + esc(h.comando) + "</code>" : "") + "</li>").join("") + "</ul>" : "";
      const titulo = [p.fase === "modelo" ? "Planificación" : p.fase === "juez" ? "Juez" : "Plantilla", p.plantilla ?? p.conexion, p.modelo].filter(Boolean).join(" · ");
      return '<details class="g-history"><summary><b>' + esc(titulo) + '</b> · ' + esc(fmtDate(p.at)) + ' · ' + esc(fmtMs(p.ms)) + (p.ok ? "" : " · interrumpida") + '</summary><div class="g-history-body">'
        + (p.corrida ? "<p>Corrida " + esc(p.corrida) + " · detalle en Dashboard</p>" : "")
        + ((p.fase !== "plantilla" || p.tokens || p.costUsd !== undefined) ? "<p>Entrada " + esc(fmtTokens(tin)) + " · salida " + esc(fmtTokens(p.tokens?.output)) + " · costo " + esc(fmtCost(p.costUsd)) + (p.estimado ? " (estimado)" : "") + "</p>" : "")
        + uso + tools + '</div></details>';
    });
    const actual = meta.estado === "trabajando" && meta.actividadDesde
      ? '<p><b>Ahora</b> · ' + esc(meta.actual ?? "Trabajando") + ' · <span data-g-elapsed="' + esc(meta.actividadDesde) + '">' + esc(fmtMs(Math.max(0, Date.now()-Date.parse(meta.actividadDesde)))) + '</span></p>'
        + (meta.herramientaActual ? "<p>Actividad reportada · " + esc(meta.herramientaActual.nombre) + (meta.herramientaActual.comando ? " · <code>" + esc(meta.herramientaActual.comando) + "</code>" : "") + "</p>" : "") : "";
    return '<section class="glog"><div class="ihead">Actividad de ejecución</div>' + actual
      + (gastoCards?.llamadas ? '<p>Tarjetas del objetivo · ' + esc(fmtCost(gastoCards.costUsd)) + (gastoCards.estimadoUsd !== undefined ? ' · estimado ' + esc(fmtCost(gastoCards.estimadoUsd)) : '') + (gastoCards.sinCosto ? ' · ' + esc(gastoCards.sinCosto) + ' llamadas sin costo informado' : '') + '</p>' : "")
      + (filas.length ? filas.join("") : '<p class="gnote">Aún no hay actividad medida para este objetivo.</p>') + '</section>';
  };
  const hist = b.goalHistory ?? [];
  const historial = hist.length ? `<div class="ghistory-list">${hist.map((old, idx) => ({ old, idx })).reverse().map(({ old, idx }) => {
    const estado = ESTADO_TXT[old.estado] ?? old.estado, ultimoCumplido = old.estado === "cumplido" && !old.plantillaCreada && idx === hist.map(x => x.estado).lastIndexOf("cumplido");
    return `<details class="g-history"><summary><b>${esc(old.text || "Objetivo sin título")}</b><span><span class="pill ${pillOf(old.estado)}">${esc(estado)}</span> ${esc(fechaTxt(old))} · ${esc(gastoTxt(old))}${old.plantillaCreada ? " · dejó una plantilla" : ""}</span></summary><div class="g-history-body">${old.resumen ? `<p><b>Resultado:</b> ${esc(old.resumen)}</p>` : ""}${old.criterio ? `<p><b>Criterio:</b> ${esc(old.criterio)}</p>` : ""}${old.plantillaCreada ? `<p>Resultado guardado como plantilla reutilizable (${esc(old.plantillaCreada.id)}).</p>` : ""}
      <div class="irow"><button class="btn sm pri" data-gbase="${idx}" ${act ? "disabled" : ""} title="Precarga un objetivo nuevo con esta meta">Usar como base</button>${ultimoCumplido ? `<button class="btn sm" id="gPromH">Guardar como plantilla</button>` : ""}</div>
      ${actividad(old)}${old.vueltas.length ? old.vueltas.slice().reverse().map(vueltaHtml).join("") : "<p>Sin vueltas registradas.</p>"}</div></details>`;
  }).join("")}</div>` : `<p class="gnote">Todavía no hay objetivos en el histórico. Cada objetivo cumplido queda aquí al terminar; los demás, cuando empiezas uno nuevo.</p>`;
  const ult = hist.at(-1), dc = b.decisionCumplido;
  const decide = dc ? `<div class="gdecide" role="status" aria-live="polite"><b>Objetivo cumplido. ¿Qué hago ahora?</b>${ult?.resumen ? `<p>${esc(ult.resumen)}</p>` : ""}${dc.sugiereRecurrente ? `<p class="grec"><b>Recomendación del agente:</b> este resultado se va a necesitar de nuevo, conviene dejarlo como plantilla. Tú decides.</p>` : ""}${dc.bloqueo ? `<p class="gwarn">${esc(dc.bloqueo)}</p>` : ""}
    <label class="ilabel">Nombre de la plantilla (opcional)<input id="gDecNom" maxlength="60" value="${esc(d.nombre)}" spellcheck="false"></label>
    <div class="irow"><button class="btn sm ${dc.sugiereRecurrente ? "pri" : ""}" data-gdec="plantilla">Dejarlo como plantilla y mantener el bot</button><button class="btn sm" data-gdec="unica">Solo esta vez</button><button class="btn sm danger" data-gdec="desaparecer" aria-describedby="gDecAviso">Desaparecer</button></div>
    <p class="gnote" id="gDecAviso">«Desaparecer» borra el bot; su resultado queda en «Bots que ya cumplieron».</p></div>` : "";
  const tab: GoalTab = tabs.get(b.id) ?? (g && g.estado !== "inactivo" ? "progreso" : "objetivo");
  const TABS: Array<[GoalTab, string]> = [["objetivo", "Objetivo"], ["progreso", "Progreso"], ["historico", `Histórico${hist.length ? ` (${hist.length})` : ""}`]];
  const tabBar = `<div class="gtabs" role="tablist" aria-label="Secciones del objetivo de ${esc(b.name)}">${TABS.map(([k, t]) => `<button class="gtab" role="tab" id="gTab-${k}" data-gtab="${k}" aria-selected="${tab === k}" aria-controls="gPan-${k}" tabindex="${tab === k ? 0 : -1}">${esc(t)}</button>`).join("")}</div>`;
  const pan = (k: GoalTab, html: string) => `<div class="gpan" role="tabpanel" id="gPan-${k}" aria-labelledby="gTab-${k}" ${tab === k ? "" : "hidden"}>${html}</div>`;
  const vacioProgreso = !g || g.estado === "inactivo" ? `<p class="gnote">${dc ? "El último objetivo ya se cumplió; míralo en «Histórico»." : `${esc(b.name)} no tiene un objetivo en curso. Define uno en la pestaña «Objetivo».`}</p>` : "";
  return `<div class="inputs goal"><div class="ihead">Objetivo<small>un resultado que el bot logra probando caminos; al cumplirse pasa al histórico y tú decides si el bot se queda con un flujo repetible</small></div>
    ${decide}${tabBar}
    ${pan("objetivo", `<p class="gnote">Cada objetivo es un trabajo hacia un resultado (por ejemplo, crear un flujo): puede iterar y corregirse hasta cumplir el criterio. No se repite solo; para eso deja el flujo como plantilla y configura un horario o disparador.</p><p class="gnote" id="gBaseMsg" role="status" aria-live="polite"></p>${sinPlantilla}${form}`)}
    ${pan("progreso", `${vacioProgreso}${head}${nec}${prom}${cont}${ctl}${back}${hitos}${caminos}${decs}${modelos}${enf}${mem}${tools}${rev}${avs}${rethink}${gasto}${actividad(g)}${g?.vueltas.length ? `<div class="glog"><div class="ihead">Bitácora<small>${g.descartadas ? `últimas ${g.vueltas.length} vueltas (${g.descartadas} anteriores resumidas en enfoques e hitos)` : "una fila por vuelta"}</small></div>${g.vueltas.slice().reverse().map(vueltaHtml).join("")}</div>` : ""}`)}
    ${pan("historico", `<div class="ihead">Histórico<small>cada objetivo con su estado, gasto y la plantilla que dejó</small></div>${historial}`)}</div>`;
}

let tick: ReturnType<typeof setInterval> | undefined;
/** Engancha los controles de la sección. `openTools` abre «Tools y MCP» (para crear la cuenta que el objetivo espera). */
export function bindObjetivo(root: HTMLElement, b: Bot, post: (m: FromWebview) => void, openTools?: () => void) {
  const d = draftOf(b);
  const $i = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
  $i<HTMLButtonElement>("#gNew")?.addEventListener("click", () => {
    if (b.goal?.estado === "esperando" || b.goal?.estado === "pausado") post({ type: "goal:stop", id: b.id });
    const text = $i<HTMLTextAreaElement>("#gText");
    if (text && !text.disabled) { text.focus(); text.select(); }
  });
  const numOf = (e: Event, min: number, def: number) => { const v = Number((e.target as HTMLInputElement).value); return Number.isFinite(v) ? Math.max(min, v) : def; };
  $i<HTMLTextAreaElement>("#gText")?.addEventListener("input", e => { d.text = (e.target as HTMLTextAreaElement).value; });
  $i<HTMLTextAreaElement>("#gCrit")?.addEventListener("input", e => { d.crit = (e.target as HTMLTextAreaElement).value; });
  $i<HTMLSelectElement>("#gModo")?.addEventListener("change", e => { d.modo = normGoalModo((e.target as HTMLSelectElement).value); });
  $i<HTMLSelectElement>("#gRev")?.addEventListener("change", e => { d.revisor = (e.target as HTMLSelectElement).value === "juez" ? "juez" : "humano"; const bx = $i<HTMLElement>("#gJBox"); if (bx) bx.hidden = d.revisor !== "juez"; });
  $i<HTMLSelectElement>("#gJConn")?.addEventListener("change", e => { d.juezConn = (e.target as HTMLSelectElement).value; d.juezModel = ""; const bx = $i<HTMLElement>("#gJBox"), ms = $i<HTMLSelectElement>("#gJModel"); if (bx && ms) { const all = JSON.parse(bx.dataset.models ?? "{}") as Record<string, string[][]>; ms.innerHTML = `<option value="">El de la conexión</option>` + (all[d.juezConn] ?? []).map(m => `<option value="${esc(m[0])}">${esc(m[1])}</option>`).join(""); } });
  $i<HTMLSelectElement>("#gJModel")?.addEventListener("change", e => { d.juezModel = (e.target as HTMLSelectElement).value; });
  $i<HTMLInputElement>("#gMax")?.addEventListener("input", e => { d.max = Math.floor(numOf(e, 1, 8)); });
  $i<HTMLInputElement>("#gSin")?.addEventListener("change", e => { d.sinTope = (e.target as HTMLInputElement).checked; if (!d.abrirTocado) d.abrir = d.sinTope; const m = $i<HTMLInputElement>("#gMax"); if (m) m.disabled = d.sinTope; const a = $i<HTMLInputElement>("#gAbrir"); if (a && !d.abrirTocado) a.checked = d.sinTope; });
  $i<HTMLInputElement>("#gAbrir")?.addEventListener("change", e => { d.abrir = (e.target as HTMLInputElement).checked; d.abrirTocado = true; });
  for (const [id, key] of [["#gHoras", "horas"], ["#gHorasC", "horas"], ["#gUsd", "usd"], ["#gUsdC", "usd"], ["#gLlam", "llam"], ["#gLlamC", "llam"]] as const) $i<HTMLInputElement>(id)?.addEventListener("input", e => { d[key] = numOf(e, 0, d[key]); });
  $i<HTMLInputElement>("#gMenores")?.addEventListener("change", e => { d.menores = (e.target as HTMLInputElement).checked; });
  $i<HTMLInputElement>("#gAvisarA")?.addEventListener("input", e => { d.avisarA = (e.target as HTMLInputElement).value; });
  $i<HTMLInputElement>("#gRecordar")?.addEventListener("input", e => { d.recordarHoras = Math.min(168, Math.max(0, Number((e.target as HTMLInputElement).value) || 0)); });
  $i<HTMLInputElement>("#gCaminos")?.addEventListener("input", e => { d.caminos = Math.min(20, Math.floor(numOf(e, 1, 5))); });
  $i<HTMLInputElement>("#gEscAuto")?.addEventListener("change", e => { d.escalarAutomatico = (e.target as HTMLInputElement).checked; });
  $i<HTMLSelectElement>("#gAl")?.addEventListener("change", e => { const v = (e.target as HTMLSelectElement).value as AlCumplir; d.alCumplir = v in AL_TXT ? v : "preguntar"; const t = $i<HTMLElement>("#gAlTxt"); if (t) t.textContent = AL_TXT[d.alCumplir].largo; });
  root.querySelectorAll<HTMLInputElement>('input[name="gFlujo"]').forEach(r => r.addEventListener("change", () => { if (r.checked) d.plan = r.value as GoalModoFlujo; }));
  $i<HTMLInputElement>("#gPromNom")?.addEventListener("input", e => { d.nombre = (e.target as HTMLInputElement).value; });
  $i<HTMLInputElement>("#gDecNom")?.addEventListener("input", e => { d.nombre = (e.target as HTMLInputElement).value; });
  // pestañas: se muestran y ocultan sin redibujar; la elegida se recuerda por bot
  const verTab = (k: GoalTab, foco = false) => { tabs.set(b.id, k); root.querySelectorAll<HTMLElement>("[data-gtab]").forEach(t => { const on = t.dataset.gtab === k; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; if (on && foco) t.focus(); }); root.querySelectorAll<HTMLElement>(".gpan").forEach(p => { p.hidden = p.id !== `gPan-${k}`; }); };
  const ORDEN: GoalTab[] = ["objetivo", "progreso", "historico"];
  root.querySelectorAll<HTMLElement>("[data-gtab]").forEach(t => {
    t.onclick = () => verTab(t.dataset.gtab as GoalTab);
    t.onkeydown = e => { const i = ORDEN.indexOf(t.dataset.gtab as GoalTab), n = e.key === "ArrowRight" ? (i + 1) % 3 : e.key === "ArrowLeft" ? (i + 2) % 3 : e.key === "Home" ? 0 : e.key === "End" ? 2 : -1; if (n >= 0) { e.preventDefault(); verTab(ORDEN[n], true); } };
  });
  // «Usar como base»: precarga el formulario de objetivo nuevo con una meta del histórico
  root.querySelectorAll<HTMLButtonElement>("[data-gbase]").forEach(x => (x.onclick = () => {
    const old = b.goalHistory?.[Number(x.dataset.gbase)]; if (!old) return;
    const pol = normPoliticas(old.politicas);
    Object.assign(d, { text: old.text, crit: old.criterio ?? "", modo: normGoalModo(old.modo), revisor: old.revisionCodigo ?? "humano", juezConn: old.juez?.connection ?? "", juezModel: old.juez?.model ?? "", alCumplir: pol.alCumplir ?? "preguntar", nombre: "" });
    const ta = $i<HTMLTextAreaElement>("#gText"), cr = $i<HTMLTextAreaElement>("#gCrit"), mo = $i<HTMLSelectElement>("#gModo"), al = $i<HTMLSelectElement>("#gAl");
    if (ta) ta.value = d.text; if (cr) cr.value = d.crit; if (mo) mo.value = d.modo; if (al) { al.value = d.alCumplir; const t = $i<HTMLElement>("#gAlTxt"); if (t) t.textContent = AL_TXT[d.alCumplir].largo; }
    verTab("objetivo"); const m = $i<HTMLElement>("#gBaseMsg"); if (m) m.textContent = `Cargué «${old.text.slice(0, 60)}${old.text.length > 60 ? "…" : ""}» como base. Ajústala y pulsa «Cumplir objetivo».`;
    ta?.focus();
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-gdec]").forEach(x => {
    const decision = x.dataset.gdec as "plantilla" | "unica" | "desaparecer";
    x.onclick = () => {
      if (decision === "desaparecer") {                               // borrar un bot: segundo clic en el mismo botón
        const paso = pasoDesaparecer(x.dataset.armado === "1", b.name);
        x.dataset.armado = paso.armado ? "1" : ""; x.textContent = paso.texto;
        const av = $i<HTMLElement>("#gDecAviso"); if (av && paso.armado) av.textContent = `${paso.texto}: «Desaparecer» borra el bot y su resultado queda en «Bots que ya cumplieron».`;
        if (!paso.enviar) return;
      }
      post({ type: "goal:decidir", id: b.id, decision, nombre: d.nombre.trim() || undefined });
    };
    const avisoInicial = $i<HTMLElement>("#gDecAviso")?.textContent ?? "";
    if (decision === "desaparecer") x.addEventListener("blur", () => { x.dataset.armado = ""; x.textContent = "Desaparecer"; const av = $i<HTMLElement>("#gDecAviso"); if (av) av.textContent = avisoInicial; });   // si pasas a otra cosa, vuelve a quedar sin armar
  });
  for (const [c, m, kc, km] of [["#gRespC", "#gRespM", "respConn", "respModel"]] as const) {
    $i<HTMLSelectElement>(c)?.addEventListener("change", e => { d[kc] = (e.target as HTMLSelectElement).value; d[km] = ""; const bx = $i<HTMLElement>("#gJBox"), ms = $i<HTMLSelectElement>(m); if (bx && ms) { const all = JSON.parse(bx.dataset.models ?? "{}") as Record<string, string[][]>; ms.innerHTML = `<option value="">El de la conexión</option>` + (all[d[kc]] ?? []).map(x => `<option value="${esc(x[0])}">${esc(x[1])}</option>`).join(""); } });
    $i<HTMLSelectElement>(m)?.addEventListener("change", e => { d[km] = (e.target as HTMLSelectElement).value; });
  }
  const pe = $i<HTMLElement>("#gPedir");
  if (pe && b.goal?.pedir) pe.appendChild(renderPedir(document, b.goal.pedir, { onGuardar: (valores, alcances, sitios) => post({ type: "goal:pedir", id: b.id, valores, alcances, sitios }), onOmitir: () => post({ type: "goal:answer", id: b.id, text: "Ahora no quiero darte esos datos: sigue sin ellos o dime qué otra opción hay." }) }));
  $i<HTMLInputElement>("#gAns")?.addEventListener("input", e => { d.ans = (e.target as HTMLInputElement).value; });
  $i<HTMLTextAreaElement>("#gRethink")?.addEventListener("input", e => { d.rethink = (e.target as HTMLTextAreaElement).value; });
  const go = $i<HTMLButtonElement>("#gGo");
  if (go) go.onclick = () => {
    if (!d.text.trim()) { $i<HTMLTextAreaElement>("#gText")?.focus(); return; }
    tabs.set(b.id, "progreso");
    post({ type: "goal:start", id: b.id, text: d.text.trim(), criterio: d.crit.trim() || undefined, modo: d.modo, maxVueltas: d.sinTope ? 0 : d.max, tiempoMin: Math.round(d.horas * 60), maxUsd: d.usd, maxLlamadas: d.llam, seguirAlAbrir: d.abrirTocado ? d.abrir : d.sinTope, revisionCodigo: d.revisor, juez: d.revisor === "juez" && d.juezConn ? { connection: d.juezConn, model: d.juezModel || undefined } : undefined,
      modoFlujo: b.template ? d.plan : undefined,
      politicas: { decideMenores: d.menores, maxCaminos: d.caminos, alCumplir: d.alCumplir, avisarA: d.avisarA.trim() || undefined, recordarHoras: d.recordarHoras || undefined, nombrePlantilla: d.nombre.trim() || undefined, respaldos: d.respConn ? [{ connection: d.respConn, model: d.respModel || undefined }] : [], escalarAutomatico: d.escalarAutomatico } });
  };
  const bt = (sel: string, fn: () => void) => { const e = $i<HTMLButtonElement>(sel); if (e) e.onclick = fn; };
  bt("#gLoginNav", () => post({ type: "goal:login", id: b.id }));
  bt("#gPerfilOk", () => post({ type: "goal:permitirPerfil", id: b.id }));
  bt("#gDomOk", () => post({ type: "goal:permitirDominio", id: b.id }));
  bt("#gProm", () => post({ type: "goal:promover", id: b.id, nombre: d.nombre.trim() || undefined }));
  bt("#gPromH", () => post({ type: "goal:promover", id: b.id, nombre: d.nombre.trim() || undefined }));
  bt("#gStop", () => post({ type: "goal:stop", id: b.id }));
  bt("#gPause", () => post({ type: "goal:pause", id: b.id }));
  bt("#gContinue", () => post({ type: "goal:continue", id: b.id, limites: b.goal?.estado === "pausado" || b.goal?.estado === "agotado" ? { tiempoMin: Math.round(d.horas * 60), maxUsd: d.usd, maxLlamadas: d.llam } : undefined }));
  bt("#gCode", () => post({ type: "goal:approveCode", id: b.id }));
  bt("#gResume", () => post({ type: "goal:resume", id: b.id }));
  bt("#gAcct", () => openTools?.());
  bt("#gUsarEquipo", () => { const i = Number($i<HTMLSelectElement>("#gEquipo")?.value), o = b.goal?.necesidad?.opciones?.[i]; if (o) post({ type: "goal:answer", id: b.id, text: o.texto }); });
  bt("#gLogin", () => post({ type: "conn:login", id: b.engine }));
  bt("#gBack", () => post({ type: "goal:backTemplate", id: b.id }));
  bt("#gRethinkGo", () => { if (d.rethink.trim()) { post({ type: "goal:rethink", id: b.id, text: d.rethink.trim() }); d.rethink = ""; } });
  root.querySelectorAll<HTMLButtonElement>("[data-gtool]").forEach(x => (x.onclick = () => post({ type: "goal:revokeTool", id: b.id, tool: x.dataset.gtool! })));
  const an = $i<HTMLButtonElement>("#gAnswer"), send = () => { if (d.ans.trim()) { post({ type: "goal:answer", id: b.id, text: d.ans.trim() }); d.ans = ""; } };
  if (an) an.onclick = send;
  const ai = $i<HTMLInputElement>("#gAns"); if (ai) ai.onkeydown = e => { if (e.key === "Enter") send(); };
  // la cuenta regresiva de «próxima vuelta en…»
  if (tick) { clearInterval(tick); tick = undefined; }
  const prox = root.querySelectorAll<HTMLElement>("[data-gprox]");
  if (prox.length) tick = setInterval(() => prox.forEach(p => { p.textContent = enTxt(p.dataset.gprox); }), 1000);
}
/** Mientras se escribe en la meta, el criterio, la respuesta o los frenos no se redibuja el panel. */
const ESCRIBIENDO = new Set(["gPromNom", "gDecNom", "gCaminos", "gAvisarA", "gRecordar", "gMaxEsc", "gText", "gCrit", "gAns", "gRethink", "gMax", "gHoras", "gUsd", "gLlam", "gHorasC", "gUsdC", "gLlamC"]);
export const writingGoal = (ae: Element | null) => !!ae && ESCRIBIENDO.has(ae.id);
/** Igual que goalClip, pero mirando al bot entero: un objetivo cumplido sale de `goal` y entra al histórico en el mismo cambio, así que también cuenta. */
export function goalClipBot(prev: Bot | undefined, cur: Bot): "work" | "celebrate" | "sleep" | null {
  const clip = goalClip(prev?.goal, cur.goal);
  if (clip) return clip;
  const a = prev?.goalHistory?.length ?? 0, b = cur.goalHistory?.length ?? 0;
  return prev && !cur.goal && b > a && cur.goalHistory?.at(-1)?.estado === "cumplido" ? "celebrate" : null;
}
/** ¿Cambió algo que merece una animación del bot? Devuelve el clip pedido. */
export function goalClip(prev: Goal | undefined, cur: Goal | undefined): "work" | "celebrate" | "sleep" | null {
  if (!cur) return null;
  const n = (g: Goal) => (g.descartadas ?? 0) + g.vueltas.length;
  if (cur.estado === "trabajando" && (prev?.estado !== "trabajando" || n(prev) !== n(cur))) return "work";
  if (cur.estado === "cumplido" && prev?.estado !== "cumplido") return "celebrate";
  if ((cur.estado === "agotado" || cur.estado === "pausado") && prev?.estado !== cur.estado) return "sleep";
  return null;
}

setInterval(() => {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-g-elapsed]"))) {
    const desde = Date.parse(el.dataset.gElapsed ?? "");
    if (Number.isFinite(desde)) el.textContent = fmtMs(Math.max(0, Date.now() - desde));
  }
}, 1000);
