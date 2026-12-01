/**
 * Pantalla «Marcas» (HU-3): una marca es un cliente con una cuenta por canal (src/gruposCuentas.ts) y su almacenamiento S3/R2. Dos pestañas: «Marcas»
 * (lista y detalle: una fila por canal más el almacenamiento, los bots de la marca con «Agregar bot» y «Quitar»; crear, renombrar, archivar/restaurar y borrar)
 * y «Gasto» (el tablero por marca, webview/tableroMarcas.ts).
 * Solo HTML y eventos: las reglas (nombre repetido, borrado bloqueado) son las funciones puras de gruposCuentas.ts, y el host las vuelve a aplicar.
 */
import type { AccountInfo } from "../src/services";
import type { FromWebview } from "../src/types";
import { AVISO_ARCHIVADA, AYUDA_S3, ETIQUETA_RED, RANURAS_PANTALLA, avisoMoverBot, botsAgregables, cuentasCompartidas, esArchivada, etiquetaRanura, evaluarBorrado, marcaDeCuenta, problemaNombre, resumenMarcas, type GrupoCuentas } from "../src/gruposCuentas";
import type { TableroMontado } from "./tableroMarcas";
import { alcanceHtml, cablearAlcance, type AlcanceVista } from "./alcance";
import type { Alcance } from "../src/praderas";

export interface DatosMarcas {
  grupos: readonly GrupoCuentas[];
  bots: ReadonlyArray<{ id: string; name: string; grupoCuentas?: string }>;
  publicaciones: ReadonlyArray<{ botId: string }>;
  /** `undefined` = las cuentas aún no cargan (o fallaron). */
  cuentas: readonly AccountInfo[] | undefined;
  /** Alcance por pradera (solo de vista): los bots y publicaciones de arriba ya vienen filtrados. */
  alcance?: AlcanceVista & { cambiar(m: Alcance): void };
}
interface Estado { pestana: "marcas" | "gasto"; sel: string | null; creando: boolean; renombrando: boolean; confirmar: "" | "borrar" | "archivar"; error: string; esperando: string; /** bot elegido en «Agregar bot» */ agregar: string; /** bot cuyo traslado espera confirmación */ moviendo: string }
/** Estado de la pantalla; vive mientras el panel esté abierto. */
export const marcasUI: Estado = { pestana: "marcas", sel: null, creando: false, renombrando: false, confirmar: "", error: "", esperando: "", agregar: "", moviendo: "" };

const plural = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`;

export function renderMarcas(el: HTMLElement, d: DatosMarcas, post: (m: FromWebview) => void, esc: (s: unknown) => string, cerrar: () => void, repintar: () => void, abrirCuentas: () => void, tablero: TableroMontado): void {
  const u = marcasUI;
  if (u.esperando) { const nueva = d.grupos.find(g => g.nombre.trim().toLowerCase() === u.esperando.toLowerCase()); if (nueva) { u.sel = nueva.id; u.esperando = ""; } }
  if (u.sel && !d.grupos.some(g => g.id === u.sel)) { u.sel = null; u.confirmar = ""; u.renombrando = false; u.agregar = ""; u.moviendo = ""; }
  const resumen = resumenMarcas(d.grupos, d.bots, d.publicaciones);
  const g = d.grupos.find(x => x.id === u.sel);
  const res = resumen.find(x => x.id === u.sel);
  const orden = [...resumen].sort((a, b) => Number(a.archivada) - Number(b.archivada));

  const lista = orden.map(r => `<li><button class="marca-fila${r.id === u.sel ? " on" : ""}${r.archivada ? " arch" : ""}" data-marca="${esc(r.id)}" aria-pressed="${r.id === u.sel}" aria-label="${esc(r.nombre)}: ${esc(plural(r.redes.length, "canal conectado", "canales conectados"))}, ${esc(plural(r.bots, "bot", "bots"))}${r.archivada ? ", archivada" : ""}">
      <b>${esc(r.nombre)}</b>${r.archivada ? `<span class="badge arch">Archivada</span>` : ""}
      <span class="mini">${esc(r.redes.length ? r.redes.map(x => ETIQUETA_RED[x]).join(" · ") : "Sin canales conectados")} · ${esc(plural(r.bots, "bot", "bots"))}</span></button></li>`).join("");

  const nuevo = u.creando
    ? `<form class="form marca-form" id="mNuevoForm" novalidate><label>Nombre de la marca<input id="mNuevoNombre" maxlength="60" autocomplete="off" aria-describedby="mErr" placeholder="Nombre del cliente"></label>
        <div class="row"><button class="btn sm pri" type="submit">Crear marca</button><button class="btn sm" type="button" id="mNuevoCancel">Cancelar</button></div></form>`
    : `<button class="btn pri" id="mNuevo" aria-label="Crear una marca nueva">Nueva marca</button>`;

  const detalle = g && res ? detalleHtml(g, res, d, esc) : "";
  const gasto = u.pestana === "gasto";
  const pestanas = `<div class="mtabs" role="tablist" aria-label="Secciones de Marcas">${(["marcas", "gasto"] as const).map(p => `<button type="button" class="mtab${u.pestana === p ? " on" : ""}" role="tab" id="mTab-${p}" data-pestana="${p}" aria-selected="${u.pestana === p}" aria-controls="mPanel" tabindex="${u.pestana === p ? 0 : -1}">${p === "marcas" ? "Marcas" : "Gasto"}</button>`).join("")}</div>`;
  el.innerHTML = `<div class="dhead"><h2>Marcas</h2><button class="x" aria-label="Cerrar">×</button></div>
    ${d.alcance ? `<div class="alcance-caja" id="mAlcance">${alcanceHtml(d.alcance)}</div>` : ""}
    ${pestanas}
    ${gasto ? "" : `<div class="dtools">${nuevo}</div>`}
    <div class="dbody marcas" id="mPanel" role="tabpanel" aria-labelledby="mTab-${u.pestana}">${gasto ? "" : `
      <p class="help">Cada marca es un cliente: una cuenta por canal, su almacenamiento y los bots que trabajan para ella.</p>
      <div id="mErr" class="errbox" role="alert" ${u.error ? "" : "hidden"}>${esc(u.error)}</div>
      ${d.cuentas === undefined ? `<div class="errbox" role="alert">No pude cargar las cuentas. Revisa la sección Cuentas de Tools y MCP e inténtalo de nuevo.</div>` : ""}
      ${orden.length ? `<ul class="marca-lista" aria-label="Marcas">${lista}</ul>` : `<div class="empty">Aún no hay marcas.<br>Crea la primera con «Nueva marca».</div>`}
      ${detalle}`}
    </div>`;

  // ---- eventos
  el.querySelector<HTMLButtonElement>(".x")!.onclick = cerrar;
  if (d.alcance) cablearAlcance(el.querySelector<HTMLElement>("#mAlcance")!, d.alcance.cambiar);
  const tabs = Array.from(el.querySelectorAll<HTMLButtonElement>("[data-pestana]"));
  const irA = (p: Estado["pestana"]) => { if (u.pestana === p) return; u.pestana = p; u.error = ""; if (p === "gasto") tablero.abrir(); repintar(); queueMicrotask(() => el.querySelector<HTMLButtonElement>(`#mTab-${p}`)?.focus()); };
  tabs.forEach((b, i) => { b.onclick = () => irA(b.dataset.pestana as Estado["pestana"]); b.onkeydown = (e: KeyboardEvent) => { const paso = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (paso) { e.preventDefault(); irA(tabs[(i + paso + tabs.length) % tabs.length].dataset.pestana as Estado["pestana"]); } }; });
  if (gasto) { tablero.pintar(el.querySelector<HTMLElement>("#mPanel")!); return; }
  const fallo = (m: string) => { u.error = m; repintar(); };
  el.querySelectorAll<HTMLButtonElement>("[data-marca]").forEach(b => b.onclick = () => { u.sel = u.sel === b.dataset.marca ? null : b.dataset.marca!; u.confirmar = ""; u.renombrando = false; u.agregar = ""; u.moviendo = ""; u.error = ""; repintar(); });
  el.querySelector<HTMLButtonElement>("#mNuevo")?.addEventListener("click", () => { u.creando = true; u.error = ""; repintar(); });
  el.querySelector<HTMLButtonElement>("#mNuevoCancel")?.addEventListener("click", () => { u.creando = false; u.error = ""; repintar(); });
  const nf = el.querySelector<HTMLFormElement>("#mNuevoForm");
  if (nf) {
    const inp = nf.querySelector<HTMLInputElement>("#mNuevoNombre")!;
    nf.onsubmit = e => { e.preventDefault(); const p = problemaNombre(d.grupos, inp.value); if (p) return fallo(p); u.creando = false; u.error = ""; u.esperando = inp.value.trim(); post({ type: "marca:crear", nombre: inp.value }); repintar(); };
    nf.onkeydown = e => { if (e.key === "Escape") { u.creando = false; u.error = ""; repintar(); } };
    inp.focus();
  }
  if (!g) return;
  el.querySelector<HTMLButtonElement>("#mRenombrar")?.addEventListener("click", () => { u.renombrando = true; u.error = ""; repintar(); });
  const rf = el.querySelector<HTMLFormElement>("#mRenForm");
  if (rf) {
    const inp = rf.querySelector<HTMLInputElement>("#mRenNombre")!;
    rf.onsubmit = e => { e.preventDefault(); const p = problemaNombre(d.grupos, inp.value, g.id); if (p) return fallo(p); u.renombrando = false; u.error = ""; post({ type: "marca:renombrar", id: g.id, nombre: inp.value }); repintar(); };
    rf.onkeydown = e => { if (e.key === "Escape") { u.renombrando = false; u.error = ""; repintar(); } };
    rf.querySelector<HTMLButtonElement>("#mRenCancel")!.onclick = () => { u.renombrando = false; u.error = ""; repintar(); };
    inp.focus(); inp.select();
  }
  el.querySelectorAll<HTMLSelectElement>("[data-red]").forEach(s => s.onchange = () => { u.error = ""; post({ type: "marca:cuenta", id: g.id, red: s.dataset.red!, cuenta: s.value || null }); });
  el.querySelectorAll<HTMLButtonElement>("[data-conectar]").forEach(b => b.onclick = abrirCuentas);
  // bots de la marca: agregar (con confirmación si hoy son de otra marca) y quitar; el mismo mensaje que la ficha del bot (bot:update → grupoCuentas)
  const asignarBot = (botId: string, marca: string) => { u.agregar = ""; u.moviendo = ""; u.error = ""; post({ type: "bot:update", bot: { id: botId, grupoCuentas: marca } }); repintar(); };
  el.querySelector<HTMLSelectElement>("#mBotElegir")?.addEventListener("change", e => { u.agregar = (e.target as HTMLSelectElement).value; });
  el.querySelector<HTMLButtonElement>("#mBotAgregar")?.addEventListener("click", () => {
    const sel = el.querySelector<HTMLSelectElement>("#mBotElegir")!, id = sel.value || u.agregar;
    const bot = d.bots.find(b => b.id === id);
    if (!bot) { u.error = "Elige el bot que quieres agregar."; return repintar(); }
    if (avisoMoverBot(bot, d.grupos, g.id)) { u.agregar = id; u.moviendo = id; u.error = ""; return repintar(); }
    asignarBot(id, g.id);
  });
  el.querySelector<HTMLButtonElement>("#mBotMoverOk")?.addEventListener("click", () => asignarBot(u.moviendo, g.id));
  el.querySelector<HTMLButtonElement>("#mBotMoverNo")?.addEventListener("click", () => { u.moviendo = ""; repintar(); });
  el.querySelectorAll<HTMLButtonElement>("[data-bot-quitar]").forEach(b => b.onclick = () => asignarBot(b.dataset.botQuitar!, ""));
  // archivar / restaurar: restaurar es directo; archivar pide confirmar en línea (sin diálogos del navegador)
  el.querySelector<HTMLButtonElement>("#mArchivar")?.addEventListener("click", () => { u.confirmar = "archivar"; repintar(); });
  el.querySelector<HTMLButtonElement>("#mArchivarOk")?.addEventListener("click", () => { u.confirmar = ""; post({ type: "marca:archivar", id: g.id, archivar: true, nota: el.querySelector<HTMLInputElement>("#mMotivo")?.value }); repintar(); });
  el.querySelector<HTMLButtonElement>("#mRestaurar")?.addEventListener("click", () => { post({ type: "marca:archivar", id: g.id, archivar: false }); });
  el.querySelector<HTMLButtonElement>("#mBorrar")?.addEventListener("click", () => {
    const v = evaluarBorrado(g.id, d.bots, d.publicaciones);
    void v; u.confirmar = "borrar"; u.error = ""; repintar();
  });
  el.querySelector<HTMLButtonElement>("#mBorrarOk")?.addEventListener("click", () => { u.confirmar = ""; u.sel = null; post({ type: "marca:borrar", id: g.id }); repintar(); });
  el.querySelector<HTMLButtonElement>("#mCancelar")?.addEventListener("click", () => { u.confirmar = ""; u.error = ""; repintar(); });
}

function detalleHtml(g: GrupoCuentas, r: ReturnType<typeof resumenMarcas>[number], d: DatosMarcas, esc: (s: unknown) => string): string {
  const u = marcasUI;
  const arch = esArchivada(g);
  const mios = d.bots.filter(b => b.grupoCuentas === g.id);
  const filas = RANURAS_PANTALLA.map(red => {
    const opciones = (d.cuentas ?? []).filter(a => a.service === red);
    const actual = g.cuentas[red];
    const cuenta = opciones.find(a => a.id === actual);
    const etiqueta = etiquetaRanura(red);
    const estado = cuenta ? (cuenta.ready ? "Lista" : "Pendiente de conexión") : actual ? "La cuenta ya no existe" : "Sin cuenta";
    return `<li class="marca-red${red === "s3" ? " s3" : ""}"><b>${esc(etiqueta)}</b>
      <span class="${actual && cuenta ? "" : "mini"}">${esc(cuenta ? cuenta.name : actual ? actual : "Sin cuenta")}</span>${actual ? `<span class="mini">${esc(estado)}</span>` : ""}
      ${opciones.length
        ? `<select data-red="${esc(red)}" aria-label="Cuenta de ${esc(etiqueta)} para la marca ${esc(g.nombre)}"><option value="">Sin cuenta</option>${opciones.map(a => `${opcionCuenta(a, actual, g, d.grupos, esc)}`).join("")}</select>`
        : `<button class="btn sm" data-conectar="${esc(red)}" aria-label="Conectar una cuenta de ${esc(etiqueta)}">Conectar</button>`}${red === "s3" ? `<span class="mini ayuda-s3">${esc(AYUDA_S3)}</span>` : ""}</li>`;
  }).join("");

  const comp = cuentasCompartidas(d.grupos, g.id);
  const compartidas = comp.length ? `<div class="aviso" role="status">${comp.map(c => {
    const cuenta = (d.cuentas ?? []).find(a => a.id === c.cuentaId);
    return esc("La cuenta «" + (cuenta?.name ?? c.cuentaId) + "» (" + etiquetaRanura(c.ranura) + ") también es de la marca " + c.conMarcas.map(n => "«" + n + "»").join(", ") + ". Déjala en una sola marca.");
  }).join(" ")}</div>` : "";
  const titulo = u.renombrando
    ? `<form class="marca-form" id="mRenForm" novalidate><label>Nuevo nombre<input id="mRenNombre" maxlength="60" autocomplete="off" value="${esc(g.nombre)}" aria-describedby="mErr"></label>
        <div class="row"><button class="btn sm pri" type="submit">Guardar nombre</button><button class="btn sm" type="button" id="mRenCancel">Cancelar</button></div></form>`
    : `<div class="row marca-tit"><h3>${esc(g.nombre)}</h3><button class="btn sm" id="mRenombrar" aria-label="Renombrar la marca ${esc(g.nombre)}">Renombrar</button></div>`;

  let acciones: string;
  if (u.confirmar === "archivar") {
    acciones = `<div class="confirma" role="group" aria-label="Confirmar archivo"><p>Archivar «${esc(g.nombre)}»: sus bots la conservan, pero no publicarán hasta que la restaures.</p>
      <label>Motivo (opcional)<input id="mMotivo" maxlength="200" value="${esc(g.nota ?? "")}" placeholder="Ej. el cliente pausó el contrato"></label>
      <div class="row"><button class="btn sm danger" id="mArchivarOk">Archivar</button><button class="btn sm" id="mCancelar">Cancelar</button></div></div>`;
  } else if (u.confirmar === "borrar") {
    const v = evaluarBorrado(g.id, d.bots, d.publicaciones);
    acciones = v.ok
      ? `<div class="confirma" role="group" aria-label="Confirmar borrado"><p>¿Borrar «${esc(g.nombre)}»? Se quitan también sus cuentas asignadas; no se pueden recuperar.</p><div class="row"><button class="btn sm danger" id="mBorrarOk">Sí, borrar</button><button class="btn sm" id="mCancelar">Cancelar</button></div></div>`
      : `<div class="confirma" role="group" aria-label="Borrado bloqueado"><p>${esc(v.motivo)}</p><div class="row">${arch ? "" : `<button class="btn sm pri" id="mArchivar">Archivar esta marca</button>`}<button class="btn sm" id="mCancelar">Entendido</button></div></div>`;
  } else {
    acciones = `<div class="row">${arch ? `<button class="btn sm pri" id="mRestaurar" aria-label="Restaurar la marca ${esc(g.nombre)}">Restaurar</button>` : `<button class="btn sm" id="mArchivar" aria-label="Archivar la marca ${esc(g.nombre)}">Archivar</button>`}
      <button class="btn sm danger" id="mBorrar" aria-label="Borrar la marca ${esc(g.nombre)}">Borrar</button></div>`;
  }

  return `<section class="marca-detalle" aria-label="Detalle de ${esc(g.nombre)}">
    ${titulo}
    ${arch ? `<div class="aviso" role="status">${esc(AVISO_ARCHIVADA)}${g.nota ? ` · ${esc(g.nota)}` : ""}</div>` : ""}
    ${compartidas}
    <h4>Cuentas por canal</h4><ul class="marca-redes">${filas}</ul>
    <h4>Bots de la marca (${r.bots})</h4>
    ${mios.length ? `<ul class="marca-bots">${mios.map(b => `<li><span>${esc(b.name)}${arch ? ` <span class="mini">${esc(AVISO_ARCHIVADA)}</span>` : ""}</span><button type="button" class="btn sm" data-bot-quitar="${esc(b.id)}" aria-label="Quitar ${esc(b.name)} de la marca ${esc(g.nombre)}">Quitar</button></li>`).join("")}</ul>` : `<div class="empty sm">Ningún bot trabaja para esta marca todavía.</div>`}
    ${agregarBotHtml(g, d, esc)}
    ${acciones}</section>`;
}

/** Una opción del selector de cuenta: las que ya son de otra marca salen deshabilitadas con el nombre de la marca dueña. */
function opcionCuenta(a: AccountInfo, actual: string | undefined, g: GrupoCuentas, grupos: readonly GrupoCuentas[], esc: (s: unknown) => string): string {
  const otra = a.id === actual ? undefined : marcaDeCuenta(grupos, a.id, g.id);
  return `<option value="${esc(a.id)}" ${a.id === actual ? "selected" : ""} ${otra ? "disabled" : ""}>${esc(a.name + (otra ? " · ya es de la marca «" + otra.nombre + "»" : ""))}</option>`;
}

/** «Agregar bot»: lista de bots sin marca o de otra marca; si el elegido ya es de otra, pide confirmar el traslado en línea. */
function agregarBotHtml(g: GrupoCuentas, d: DatosMarcas, esc: (s: unknown) => string): string {
  const u = marcasUI;
  const candidatos = botsAgregables(d.bots, g.id);
  if (!candidatos.length) return `<p class="mini">No hay otros bots para agregar.</p>`;
  const nombreMarca = (id?: string) => d.grupos.find(x => x.id === id)?.nombre;
  const mover = u.moviendo ? d.bots.find(b => b.id === u.moviendo) : undefined;
  const aviso = mover ? avisoMoverBot(mover, d.grupos, g.id) : null;
  if (mover && aviso) return `<div class="confirma" role="group" aria-label="Confirmar traslado del bot"><p>${esc(aviso)}</p><div class="row"><button type="button" class="btn sm pri" id="mBotMoverOk">Mover a «${esc(g.nombre)}»</button><button type="button" class="btn sm" id="mBotMoverNo">Cancelar</button></div></div>`;
  return `<div class="marca-agregar row"><label>Agregar bot<select id="mBotElegir"><option value="">Elige un bot…</option>${candidatos.map(b => `<option value="${esc(b.id)}" ${b.id === u.agregar ? "selected" : ""}>${esc(b.name + (b.grupoCuentas ? " · hoy de «" + (nombreMarca(b.grupoCuentas) ?? "otra marca") + "»" : " · sin marca"))}</option>`).join("")}</select></label><button type="button" class="btn sm pri" id="mBotAgregar">Agregar</button></div>`;
}
