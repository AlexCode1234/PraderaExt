import type { FromWebview, VideoCatalog } from "../src/types";

/**
 * Cajón «Videos»: galería de estilos con miniatura (generada en el build por un render determinista de un cuadro), filtros por uso y un formulario
 * para elegir estilo + formato (o anuncio) + aspecto + música y generar el video con el mismo motor de las tarjetas.
 * 0.21: «Dirección» (paleta, tipografía, ritmo, transición, luz, semilla y presentador) con vista previa de un cuadro.
 */
export interface StudioState {
  uso: string; q: string; estilo: string; formato: string; aspecto: string; musica: string; variante: number; datos: string;
  status?: { state: "working" | "done" | "error"; text: string; path?: string };
  /** Dirección (todo opcional) y vista previa de un cuadro. */
  dir: DirState; preview?: { state: "working" | "done" | "error"; text: string; imagen?: string; ajustes?: string[] };
}
/** Lo que el estudio expone de `guion.direccion` y `guion.presentador`; cada bloque se aplica solo si su casilla está marcada. */
export interface DirState {
  paleta: boolean; fondo: string; texto: string; acento: string; acento2: string; desdeImagen: boolean;
  tipo: boolean; titular: string; cuerpo: string; ritmo: string; transicion: string;
  luz: boolean; velo: string; vineta: number; grano: number; tinte: boolean; tinteColor: string; tinteInt: number; desenfoque: number;
  semilla: string; pres: boolean; presImagen: string; presPos: string; presMarco: string;
}
const DIR0: DirState = { paleta: false, fondo: "#101014", texto: "#f6f4ee", acento: "#ffd400", acento2: "#ff3b6b", desdeImagen: false, tipo: false, titular: "", cuerpo: "", ritmo: "", transicion: "", luz: false, velo: "ninguno", vineta: 0.3, grano: 0.1, tinte: false, tinteColor: "#ff8a3d", tinteInt: 0.25, desenfoque: 0, semilla: "", pres: false, presImagen: "", presPos: "der", presMarco: "circulo" };
export const studio: StudioState = { uso: "", q: "", estilo: "", formato: "", aspecto: "9:16", musica: "", variante: 15, datos: "", status: undefined, dir: { ...DIR0 }, preview: undefined };
const USOS: Array<[string, string]> = [["", "Todos"], ["anuncio", "Anuncio"], ["noticia", "Noticia"], ["dato", "Dato"], ["explicativo", "Explicativo"], ["producto", "Producto"], ["narrativo", "Narrativo"], ["marca", "Marca"]];
const COSTO: Record<string, string> = { bajo: "render rápido", medio: "render medio", alto: "render lento" };

/** La dirección elegida como JSON de `guion.direccion` y el presentador como JSON de `guion.presentador` (vacío = nada elegido). */
export function direccionDeEstudio(d: DirState): { direccion: string; presentador: string } {
  const o: Record<string, unknown> = {};
  if (d.paleta) o.paleta = { fondo: d.fondo, texto: d.texto, acento: d.acento, acento2: d.acento2 }; else if (d.desdeImagen) o.paletaDesde = "imagen";
  if (d.tipo && (d.titular || d.cuerpo)) o.tipografia = { ...(d.titular ? { titular: d.titular } : {}), ...(d.cuerpo ? { cuerpo: d.cuerpo } : {}) };
  if (d.ritmo) o.ritmo = d.ritmo;
  if (d.transicion) o.transicion = d.transicion;
  if (d.luz) o.luz = { velo: d.velo, "viñeta": d.vineta, grano: d.grano, desenfoqueFondo: d.desenfoque, ...(d.tinte ? { tinte: { color: d.tinteColor, intensidad: d.tinteInt } } : {}) };
  if (d.semilla.trim()) o.semilla = /^[0-9]+$/.test(d.semilla.trim()) ? Number(d.semilla.trim()) : d.semilla.trim();
  return { direccion: Object.keys(o).length ? JSON.stringify(o) : "", presentador: d.pres && d.presImagen.trim() ? JSON.stringify({ imagen: d.presImagen.trim(), posicion: d.presPos, marco: d.presMarco }) : "" };
}

function sampleFor(cat: VideoCatalog, formato: string): string {
  const f = cat.formatos.find(x => x.id === formato), a = cat.anuncios.find(x => x.id === formato);
  return JSON.stringify(f ? f.ejemplo : a ? a.ejemplo : {}, null, 2);
}

const RITMOS: Array<[string, string]> = [["", "el del estilo"], ["calmo", "calmo"], ["medio", "medio"], ["rapido", "rápido"]];
const TRANS: Array<[string, string]> = [["", "la del estilo"], ["corte", "corte"], ["fundido", "fundido"], ["barrido", "barrido"], ["empuje", "empuje"], ["zoom", "zoom"], ["flash", "flash"], ["whip-pan", "latigazo"]];
function dirHtml(cat: VideoCatalog, esc: (s: unknown) => string): string {
  const d = studio.dir, fam = cat.fuentes ?? [];
  const sel = (k: keyof DirState, opts: Array<[string, string]>, redraw = false) => `<select data-dir="${k}"${redraw ? ` data-redraw="1"` : ""}>${opts.map(([v, t]) => `<option value="${esc(v)}"${String(d[k]) === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  const chk = (k: keyof DirState, t: string) => `<label class="vchk"><input type="checkbox" data-dir="${k}" data-redraw="1"${d[k] ? " checked" : ""}> ${esc(t)}</label>`;
  const col = (k: keyof DirState, t: string) => `<label>${esc(t)}<input type="color" data-dir="${k}" value="${esc(d[k])}"></label>`;
  const rng = (k: keyof DirState, t: string, max: number, step: number) => `<label>${esc(t)}<input type="range" data-dir="${k}" min="0" max="${max}" step="${step}" value="${esc(d[k])}"></label>`;
  const fams: Array<[string, string]> = [["", "la del estilo"], ...fam.map(f => [f, f] as [string, string])];
  return `<details class="vdir"><summary>Dirección (opcional): paleta, tipografía, ritmo, luz y presentador</summary>
    <p class="vhint">Lo que elijas sobreescribe al estilo. Si un color no se lee sobre el fondo, el motor ajusta su luminosidad solo y te avisa en la vista previa. En un flujo, la tarjeta «Director de video» deja que la IA dirija todo esto según el contenido.</p>
    <div class="vform">${chk("paleta", "Paleta propia")}${d.paleta ? col("fondo", "Fondo") + col("texto", "Texto") + col("acento", "Acento") + col("acento2", "Acento 2") : chk("desdeImagen", "Paleta desde la imagen del guion")}</div>
    <div class="vform">${chk("tipo", "Tipografía propia")}${d.tipo ? `<label>Titular${sel("titular", fams)}</label><label>Cuerpo${sel("cuerpo", fams)}</label>` : ""}</div>
    <div class="vform"><label>Ritmo${sel("ritmo", RITMOS)}</label><label>Transición${sel("transicion", TRANS)}</label><label>Semilla<input type="text" data-dir="semilla" value="${esc(d.semilla)}" placeholder="vacía"></label></div>
    <div class="vform">${chk("luz", "Luz sobre las imágenes de fondo")}${d.luz ? `<label>Velo${sel("velo", [["ninguno", "ninguno"], ["abajo", "abajo"], ["completo", "completo"], ["lateral", "lateral"]])}</label>${rng("vineta", "Viñeta", 1, 0.05)}${rng("grano", "Grano", 1, 0.05)}${rng("desenfoque", "Desenfoque del fondo", 30, 1)}${chk("tinte", "Tinte")}${d.tinte ? col("tinteColor", "Color del tinte") + rng("tinteInt", "Intensidad", 1, 0.05) : ""}` : ""}</div>
    <div class="vform">${chk("pres", "Presentador (personaje animado)")}${d.pres ? `<label>Imagen<input type="text" data-dir="presImagen" value="${esc(d.presImagen)}" placeholder="~/Pradera/imagenes/presentador.png"></label><label>Posición${sel("presPos", [["izq", "izquierda"], ["der", "derecha"], ["centro", "centro"], ["esquina", "esquina"]])}</label><label>Marco${sel("presMarco", [["circulo", "círculo"], ["tarjeta", "tarjeta"], ["sin-marco", "sin marco"]])}</label>` : ""}</div>
    ${d.pres ? `<p class="vhint">El presentador respira, se balancea y un aro reacciona a la amplitud de la voz. No sincroniza los labios.</p>` : ""}
  </details>`;
}

export function renderStudio(el: HTMLElement, cat: VideoCatalog | null, post: (m: FromWebview) => void, esc: (s: unknown) => string, close: () => void) {
  if (!cat) {
    el.innerHTML = `<div class="dhead"><h2>Videos</h2><button class="x" aria-label="Cerrar">×</button></div><div class="dbody"><div class="empty" role="status"><span class="pub-spin" aria-hidden="true"></span> Cargando el catálogo… <small>si tarda, cierra y vuelve a abrir Videos</small></div></div>`;
    (el.querySelector(".x") as HTMLElement).onclick = close;
    return;
  }
  const again = () => renderStudio(el, cat, post, esc, close);
  if (!studio.estilo) studio.estilo = cat.estilos[0]?.id ?? "";
  const est = cat.estilos.find(e => e.id === studio.estilo) ?? cat.estilos[0];
  if (!studio.formato) { studio.formato = est?.formatoNativo ?? "gancho"; studio.datos = sampleFor(cat, studio.formato); }
  if (est && !est.aspectos.includes(studio.aspecto)) studio.aspecto = est.aspectos[0];
  const q = studio.q.trim().toLowerCase();
  const list = cat.estilos.filter(e => (!studio.uso || e.usos.includes(studio.uso)) && (!q || (e.nombre + " " + e.descripcion + " " + e.usos.join(" ")).toLowerCase().includes(q)));
  const isAd = cat.anuncios.some(a => a.id === studio.formato), busy = studio.status?.state === "working";
  el.innerHTML = `<div class="dhead"><h2>Videos</h2><button class="x" aria-label="Cerrar">×</button></div>
    <div class="dtools"><div class="vchips" role="group" aria-label="Filtrar por uso">${USOS.map(([k, t]) => `<button class="btn sm${studio.uso === k ? " pri" : ""}" data-uso="${esc(k)}">${esc(t)}</button>`).join("")}</div>
      <input id="vq" type="search" placeholder="Buscar estilo…" value="${esc(studio.q)}" aria-label="Buscar estilo"></div>
    <div class="dbody">
      <div class="vgrid">${list.map(e => `<button class="vcard${e.id === studio.estilo ? " on" : ""}" data-estilo="${esc(e.id)}" aria-pressed="${e.id === studio.estilo}">
        ${e.miniatura ? `<img src="${e.miniatura}" alt="Vista previa del estilo ${esc(e.nombre)}" width="135" height="240">` : `<div class="vnone">sin miniatura</div>`}
        <b>${esc(e.nombre)}</b><small>${esc(e.usos.join(" · "))}</small><small>${esc(COSTO[e.costo] ?? e.costo)} · ${esc(e.aspectos.join(" "))}</small></button>`).join("") || `<div class="empty">Ningún estilo coincide con ese filtro.</div>`}</div>
      <h4>Generar con «${esc(est?.nombre ?? "")}»</h4>
      <p class="vhint">${esc(est?.descripcion ?? "")}</p>
      <div class="vform">
        <label>Formato<select id="vf">${cat.formatos.map(f => `<option value="${esc(f.id)}"${f.id === studio.formato ? " selected" : ""}>${esc(f.nombre)}</option>`).join("")}<optgroup label="Anuncios (6, 15 o 30 s)">${cat.anuncios.map(a => `<option value="${esc(a.id)}"${a.id === studio.formato ? " selected" : ""}>${esc(a.nombre)}</option>`).join("")}</optgroup></select></label>
        <label>Aspecto<select id="va">${(est?.aspectos ?? ["9:16"]).map(a => `<option${a === studio.aspecto ? " selected" : ""}>${esc(a)}</option>`).join("")}</select></label>
        <label>Música<select id="vm"><option value="">sin música</option>${cat.musicas.map(m => `<option${m === studio.musica ? " selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
        ${isAd ? `<label>Duración<select id="vv">${[6, 15, 30].map(v => `<option value="${v}"${v === studio.variante ? " selected" : ""}>${v} s</option>`).join("")}</select></label>` : ""}
      </div>
      <label class="vdatos">Datos (JSON; la oferta exige «hasta» y «condiciones»: los pones tú)<textarea id="vd" rows="9" spellcheck="false">${esc(studio.datos)}</textarea></label>
      ${dirHtml(cat, esc)}
      <div class="row"><button class="btn" id="vprev"${studio.preview?.state === "working" ? " disabled" : ""}>Vista previa de un cuadro</button><button class="btn pri" id="vgo"${busy ? " disabled" : ""}>${busy ? "Generando…" : "Generar video"}</button>
        ${studio.status?.state === "done" && studio.status.path ? `<button class="btn" id="vopen">Mostrar el archivo</button>` : ""}</div>
      ${studio.preview ? `<div class="vstatus ${studio.preview.state}" role="status">${esc(studio.preview.text)}${(studio.preview.ajustes ?? []).map(a => `<br>${esc(a)}`).join("")}</div>${studio.preview.imagen ? `<img class="vprev" src="${studio.preview.imagen}" alt="Vista previa del cuadro con la dirección elegida">` : ""}` : ""}
      ${studio.status ? `<div class="vstatus ${studio.status.state}" role="status">${esc(studio.status.text)}</div>` : ""}
      <div class="meta">Todo se dibuja y suena por código dentro de tu equipo (fuentes empaquetadas con licencia OFL, música y efectos sintetizados). Necesita Chrome o Edge instalado. El video queda en ~/Pradera/videos.</div>
    </div>`;
  const $ = <T extends HTMLElement>(s: string) => el.querySelector(s) as T | null;
  $(".x")!.onclick = close;
  el.querySelectorAll<HTMLElement>("[data-uso]").forEach(b => (b.onclick = () => { studio.uso = b.dataset.uso!; again(); }));
  const vq = $<HTMLInputElement>("#vq")!;
  vq.oninput = () => { studio.q = vq.value; const pos = vq.selectionStart ?? vq.value.length; again(); const n = el.querySelector<HTMLInputElement>("#vq"); n?.focus(); n?.setSelectionRange(pos, pos); };
  el.querySelectorAll<HTMLElement>("[data-estilo]").forEach(b => (b.onclick = () => {
    studio.estilo = b.dataset.estilo!;
    const e = cat.estilos.find(x => x.id === studio.estilo);
    if (e) { studio.formato = e.formatoNativo; studio.datos = sampleFor(cat, e.formatoNativo); studio.musica = ""; }
    again();
  }));
  $<HTMLSelectElement>("#vf")!.onchange = e => { studio.formato = (e.target as HTMLSelectElement).value; studio.datos = sampleFor(cat, studio.formato); again(); };
  $<HTMLSelectElement>("#va")!.onchange = e => { studio.aspecto = (e.target as HTMLSelectElement).value; };
  $<HTMLSelectElement>("#vm")!.onchange = e => { studio.musica = (e.target as HTMLSelectElement).value; };
  const vv = $<HTMLSelectElement>("#vv"); if (vv) vv.onchange = () => { studio.variante = Number(vv.value); };
  const vd = $<HTMLTextAreaElement>("#vd")!; vd.oninput = () => { studio.datos = vd.value; };
  // ---- dirección: cada control guarda su valor; las casillas vuelven a dibujar para mostrar u ocultar su bloque
  el.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-dir]").forEach(c => {
    const k = c.dataset.dir as keyof DirState, redraw = c.dataset.redraw === "1";
    c.onchange = () => { const v = c instanceof HTMLInputElement && c.type === "checkbox" ? c.checked : c instanceof HTMLInputElement && c.type === "range" ? Number(c.value) : c.value; (studio.dir as unknown as Record<string, unknown>)[k] = v; if (redraw) again(); };
  });
  $<HTMLButtonElement>("#vprev")!.onclick = () => {
    if (isAd) { studio.preview = { state: "error", text: "La vista previa es para un formato de escena; elige uno de la lista." }; again(); return; }
    const dd = direccionDeEstudio(studio.dir);
    studio.preview = { state: "working", text: "Dibujando la vista previa…" };
    post({ type: "video:preview", estilo: studio.estilo, formato: studio.formato, aspecto: studio.aspecto, datos: studio.datos, ...(dd.direccion ? { direccion: dd.direccion } : {}), ...(dd.presentador ? { presentador: dd.presentador } : {}) });
    again();
  };
  $<HTMLButtonElement>("#vgo")!.onclick = () => {
    studio.status = { state: "working", text: "Preparando…" };
    const dd = direccionDeEstudio(studio.dir);
    post({ type: "video:generate", estilo: studio.estilo, formato: studio.formato, aspecto: studio.aspecto, musica: studio.musica, variante: isAd ? studio.variante : undefined, datos: studio.datos, ...(dd.direccion ? { direccion: dd.direccion } : {}), ...(dd.presentador ? { presentador: dd.presentador } : {}) });
    again();
  };
  const vo = $<HTMLButtonElement>("#vopen"); if (vo) vo.onclick = () => post({ type: "video:reveal", path: studio.status!.path! });
}
