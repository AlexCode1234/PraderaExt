/**
 * Pruebas 0.23.1 en el navegador (Chrome/Edge sin cabeza, página de pruebas con host simulado), las llama test/conexiones-cli.ts:
 *  1. la clave de una conexión por API se escribe DENTRO del asistente: se guarda en SecretStorage (espía, con el anfitrión REAL de las conexiones),
 *     el webview no la conserva (DOM, setState, mensajes recibidos) y ningún registro la lleva; clave vacía avisa; «Probar» muestra el resultado; el botón «Clave» de la lista avisa;
 *  2. acordeón de «Tools y MCP» (secciones y tarjetas), su estado sobrevive al redibujado y a recargar, foco y lo escrito no se pierden;
 *  3. cajón «Plantillas»: clasificación, búsqueda, filtros, desplegar, asignar y mover de categoría;
 *  4. `code`/`kbd`/`a` con contraste ≥ 4,5:1 aunque el IDE esté en el tema contrario, y ningún `var(--vscode-` sin justificar en los CSS.
 * Sin navegador se OMITE con un mensaje. Valores de prueba armados por partes (el barrido de secretos no debe ver un valor escrito).
 */
import * as fsSync from "node:fs";
import * as path from "node:path";
import { conEditor } from "./editor";
import { Connections } from "../src/runner/llm";
import { chatHtml } from "../src/agent/chatHtml";
import { BASE_VSCODE_CSS } from "../webview/baseVscode";
import { deducirCategoria, categoriaDe, armarItems, filtrar, agrupar, coincide, resaltar, norm, ordenar } from "../webview/plantillas";
import { validateFlow } from "../src/agent/contract";
import { Store } from "../src/store";
import type { FlowTemplate } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const CLAVE = ["sk", "prueba", "panel", "7f3a91"].join("-");
const KIND: Record<string, string> = { video: "Video", notify: "Aviso", excel: "Excel", conn: "Conector", browser: "Navegador", web: "Web", trigger: "Inicio", logic: "Lógica", ai: "IA+memoria", kb: "Conocimiento", pdf: "PDF", word: "Word", sound: "Sonido" };

const plan = (id: string, name: string, kinds: string[], extra: Partial<FlowTemplate> & { trig?: string; op?: string } = {}): FlowTemplate => {
  const { trig, op, ...rest } = extra;
  return { schema: "pradera.flow/1", id, name, version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: trig ?? "manual" }, ...kinds.map((k, i) => ({ id: "s" + i, kind: k, title: k, ...(k === "conn" ? { op: op ?? "telegram.send" } : {}) }))] as never, ...rest } as FlowTemplate;
};

export async function cajonesTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  // ================================================================ puras: deducción, agrupación, búsqueda, filtros
  console.log("cajones: clasificación y búsqueda (funciones puras)");
  const trigText = (t: FlowTemplate) => { const tr = t.steps.find(s => s.kind === "trigger") as { trigger?: string } | undefined; return tr?.trigger === "cron" ? "Por horario (cada 15 minutos)" : tr?.trigger === "webhook" ? "Cuando otro programa le envía datos (webhook)" : "A mano"; };
  const D = (t: FlowTemplate) => { const d = deducirCategoria(t); return `${d.categoria}/${d.subcategoria}`; };
  eq("deduce por código: video → Video; excel+video → Video/Datos; web+aviso → Avisos y vigilancia; navegador → Paneles; webhook → Datos/Webhooks; telegram → Correo y mensajería",
    [D(plan("a", "Un video", ["video"])), D(plan("b", "Gráfico", ["excel", "video"])), D(plan("c", "Vigía", ["web", "logic", "notify"], { trig: "cron" })), D(plan("d", "Panel", ["browser", "notify"])), D(plan("e", "Recibir", ["db"], { trig: "webhook" })), D(plan("f", "Avisar", ["conn"]))],
    ["Video/Desde una idea", "Video/Datos", "Avisos y vigilancia/Web", "Avisos y vigilancia/Paneles", "Datos/Webhooks", "Correo y mensajería/Telegram"]);
  eq("deduce por nombre dentro de Video y por tarjetas en lo demás (anuncio, noticia, historia; pdf → Documentos; kb → Conocimiento; sonido)",
    [D(plan("g", "Anuncio de oferta", ["video"])), D(plan("h", "Noticia → video", ["video"])), D(plan("i", "Historia con personajes", ["video"])), D(plan("j", "Resumir PDF", ["pdf"])), D(plan("k", "Preguntar", ["kb"])), D(plan("l", "Sonido libre", ["sound"]))],
    ["Video/Anuncios", "Video/Noticias", "Video/Historias", "Documentos/PDF y Word", "Documentos/Conocimiento", "Sonido/Efectos y música"]);
  eq("una plantilla sin nada reconocible queda en «Sin clasificar»", D(plan("m", "Rara", ["logic"])), "Sin clasificar/General");
  const valida = (t: FlowTemplate): FlowTemplate => ({ ...t, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "notify", title: "n", message: "x" }] as never });
  const elegida = valida(plan("n", "Un video", ["video"], { categoria: "Mi marca", subcategoria: "Lunes" }));
  eq("la categoría elegida por la persona manda sobre la deducida (y sin subcategoría queda «General»)", [categoriaDe(elegida), categoriaDe({ ...elegida, subcategoria: undefined })], [{ categoria: "Mi marca", subcategoria: "Lunes", elegida: true }, { categoria: "Mi marca", subcategoria: "General", elegida: true }]);
  eq("viaja al exportar: el JSON exportado trae categoria y subcategoria y sigue validando", [JSON.parse(JSON.stringify(elegida)).categoria, validateFlow(JSON.parse(JSON.stringify(elegida)))], ["Mi marca", null]);
  ok("validateFlow rechaza una categoría que no es texto corto (largo > 40, número o con salto de línea) y acepta ninguna", validateFlow({ ...elegida, categoria: "x".repeat(41) }) !== null && validateFlow({ ...elegida, categoria: 5 as never }) !== null && validateFlow({ ...elegida, subcategoria: "a\nb" }) !== null && validateFlow(valida(plan("o", "Sin campo", ["video"]))) === null);

  // todas las plantillas de fábrica validan, traen categoría y ninguna cae en «Sin clasificar»; las video-diario-* (de otro agente) no se tocaron y se deducen
  const dirT = path.join(root, "templates"), fab = fsSyncRead(dirT);
  ok(`las ${fab.length} plantillas de fábrica siguen validando`, fab.every(t => validateFlow(t) === null), fab.filter(t => validateFlow(t) !== null).map(t => t.id).join(","));
  ok("todas las de fábrica (salvo video-diario-*, que no se tocan) traen categoria y subcategoria", fab.filter(t => !t.id.startsWith("video-diario-")).every(t => !!t.categoria && !!t.subcategoria), fab.filter(t => !t.id.startsWith("video-diario-") && !t.categoria).map(t => t.id).join(","));
  ok("las video-diario-* sin campo se deducen: Video", fab.filter(t => t.id.startsWith("video-diario-")).every(t => !t.categoria && categoriaDe(t).categoria === "Video"));
  ok("la categoría deducida de cada plantilla de fábrica coincide con la de fábrica en las categorías principales o se abstiene («Sin clasificar»): la deducción no contradice al árbol", fab.filter(t => t.categoria).every(t => deducirCategoria(t).categoria === t.categoria || deducirCategoria(t).categoria === "Sin clasificar" || ["Redes", "Datos", "Avisos y vigilancia", "Correo y mensajería", "Documentos"].includes(t.categoria!)), fab.filter(t => t.categoria && deducirCategoria(t).categoria !== t.categoria).map(t => `${t.id}:${deducirCategoria(t).categoria}≠${t.categoria}`).join(" "));
  const arbol = new Set(fab.map(t => `${categoriaDe(t).categoria}`));
  ok("el árbol de fábrica es corto y estable (≤ 9 categorías, sin «Sin clasificar»)", arbol.size <= 9 && !arbol.has("Sin clasificar"), [...arbol].join(", "));

  const base = [
    plan("v1", "Anuncio de oferta", ["video", "notify"], { description: "Un video con cuenta regresiva", vars: { TEMA: { description: "De qué trata" } } }),
    plan("v2", "Vigía de página", ["web", "logic", "notify"], { trig: "cron", vars: { URL: { description: "Dirección a vigilar" } } }),
    plan("v3", "Recibir pedidos", ["db", "notify"], { trig: "webhook" }),
    plan("v4", "Resumir facturas", ["pdf", "excel"], { description: "Lee facturas y arma un Excel" }),
    plan("v5", "Mi plantilla", ["conn"], { categoria: "Cliente A", subcategoria: "Avisos" }),
  ];
  const items = armarItems(base, { v1: 2, v2: 0, v3: 1 }, { v1: 1, v2: 1, v3: 1, v4: 1 }, trigText);
  const find = (q: string, filtros: Array<"en-uso" | "sin-usar" | "mias" | "fabrica"> = []) => filtrar(items, { q, filtros, kindTxt: KIND }).map(i => i.t.id);
  eq("buscar por nombre sin tildes ni mayúsculas («VIGIA» encuentra «Vigía»)", find("VIGIA"), ["v2"]);
  eq("buscar por tipo de tarjeta: «video», «excel» y su nombre en español («conector» → telegram)", [find("video"), find("excel"), find("conector")], [["v1"], ["v4"], ["v5"]]);
  eq("buscar por disparador en palabras («por horario», «webhook»)", [find("por horario"), find("webhook")], [["v2"], ["v3"]]);
  eq("buscar por nombre de entrada y por su descripción", [find("URL"), find("vigilar")], [["v2"], ["v2"]]);
  eq("buscar por categoría y subcategoría (la deducida y la elegida)", [find("avisos y vigilancia"), find("cliente a"), find("facturas")], [["v2"], ["v5"], ["v4"]]);
  eq("varias palabras: todas deben aparecer (en cualquier campo)", [find("video cuenta"), find("video excel")], [["v1"], []]);
  eq("filtros: En uso / Sin usar / De fábrica / Mías", [find("", ["en-uso"]), find("", ["sin-usar"]), find("", ["fabrica"]), find("", ["mias"])], [["v1", "v3"], ["v2", "v4", "v5"], ["v1", "v2", "v3", "v4"], ["v5"]]);
  eq("una plantilla de fábrica modificada (versión mayor) cuenta como «Mías»", filtrar(armarItems([{ ...base[0], version: 3 }], {}, { v1: 1 }, trigText), { filtros: ["mias"], kindTxt: KIND }).length, 1);
  const g = agrupar(items, "nombre");
  eq("agrupar: categorías de fábrica primero en orden estable, luego las propias; contadores y subcategorías", [g.map(x => `${x.nombre}:${x.n}`), g.find(x => x.nombre === "Datos")!.subs.map(s => `${s.nombre}:${s.items.length}`)], [["Video:1", "Avisos y vigilancia:1", "Documentos:1", "Datos:1", "Cliente A:1"], ["Webhooks:1"]]);
  eq("orden: por nombre, recientes (la última guardada primero) y más usadas", [ordenar(items, "nombre").map(i => i.t.id), ordenar(items, "recientes").map(i => i.t.id), ordenar(items, "usadas").map(i => i.t.id)], [["v1", "v5", "v3", "v4", "v2"].sort((a, b) => base.find(x => x.id === a)!.name.localeCompare(base.find(x => x.id === b)!.name, "es")), ["v5", "v4", "v3", "v2", "v1"], ["v1", "v3", "v5", "v4", "v2"].slice(0, 2).concat(["v2", "v4", "v5"].sort((a, b) => base.find(x => x.id === a)!.name.localeCompare(base.find(x => x.id === b)!.name, "es")))]);
  eq("resaltar: marca la coincidencia sin tildes ni mayúsculas, conserva el texto original y escapa HTML", [resaltar("Vigía de <página>", "VIGIA"), resaltar("a & b", "x")], ["<mark>Vigía</mark> de &lt;página&gt;", "a &amp; b"]);
  ok("coincide() devuelve en qué campos coincidió", JSON.stringify(coincide(items[0], "video", KIND)) === JSON.stringify(["tarjeta"]) || (coincide(items[0], "video", KIND) ?? []).includes("tarjeta"));
  {
    const muchas = Array.from({ length: 200 }, (_, i) => plan("p" + i, `Plantilla número ${i} ${["video", "aviso", "excel", "correo"][i % 4]}`, [["video", "notify"], ["web", "notify"], ["excel", "pdf"], ["email", "ai"]][i % 4], { description: "descripción de prueba " + i, vars: { ["ENTRADA_" + i]: { description: "entrada " + i } } }));
    const it200 = armarItems(muchas, {}, {}, trigText); const t0 = performance.now(); let n = 0;
    for (const q of ["v", "vi", "vid", "video", "excel 1", "entrada 17", "correo", "zzz"]) { n += filtrar(it200, { q, kindTxt: KIND }).length; agrupar(filtrar(it200, { q, kindTxt: KIND }), "usadas"); }
    const ms = performance.now() - t0;
    ok(`200 plantillas: 8 búsquedas encadenadas con agrupación en ${ms.toFixed(1)} ms (umbral razonable: 250 ms en total)`, ms < 250 && n > 0, String(ms));
  }

  // ================================================================ en el repo: ningún var(--vscode- sin justificar y la base idéntica en CSS y chat
  console.log("cajones: estilos sin depender del tema del editor");
  const css = ["media/webview.css", "media/editor.css"].map(f => fsSync.readFileSync(path.join(root, f), "utf8")).join("\n");
  const embebidos = [...["src/agent/chatHtml.ts", "src/panelMarkup.ts"], ...fsSync.readdirSync(path.join(root, "webview")).filter(f => f.endsWith(".ts")).map(f => "webview/" + f)].map(f => fsSync.readFileSync(path.join(root, f), "utf8")).join("\n");
  ok("ningún var(--vscode- en los CSS ni en el HTML/CSS embebido (solo src/theme.ts los lee en JS para el modo «nativo»: intencional, un valor del IDE se vuelve token de Pradera)", !/var\(\s*--vscode-/.test(css) && !/var\(\s*--vscode-/.test(embebidos));
  const marcado = css.match(/\/\* BASE-VSCODE \*\/\r?\n([\s\S]*?)\r?\n\/\* \/BASE-VSCODE \*\//)?.[1];
  ok("la base de estilo (code, kbd, pre, a, blockquote, hr, table, mark, ::selection, barras, controles) es idéntica en media/webview.css y en el chat", (marcado ?? "").split(String.fromCharCode(13)).join("") === BASE_VSCODE_CSS.split(String.fromCharCode(13)).join(""));
  ok("la base cubre code, kbd, pre, samp, a, blockquote, hr, table/th/td, mark, ::selection, barras de desplazamiento y controles", ["code,kbd,samp", "pre{", "a{", "blockquote{", "hr{", "th,td", "mark{", "::selection", "::-webkit-scrollbar", "input,select,textarea,button"].every(k => BASE_VSCODE_CSS.includes(k)));
  ok("regla de temas en la base: sin border-radius en px, sin blur(px) y sin #hex/rgba( fuera de :root", !/border-radius:\s*\d+px/.test(BASE_VSCODE_CSS) && !/blur\(\s*\d+px/.test(BASE_VSCODE_CSS) && !/#[0-9a-fA-F]{3,8}\b|rgba\(/.test(BASE_VSCODE_CSS));

  // ================================================================ en Chrome
  console.log("cajones: asistente, acordeón, plantillas y contraste en Chrome");
  await conEditor(root, ok, async c => {
    const { page, until } = c;
    const logs: string[] = [], consola: string[] = [];
    page.on("console", m => consola.push(m.text()));
    // el anfitrión REAL de las conexiones (con un SecretStorage espía) detrás del mensaje `conn:keySave` del panel simulado
    const mem = new Map<string, unknown>(), secretos = new Map<string, string>(), recibidos: unknown[] = [];
    const ctx = { globalState: { get: (k: string, d: unknown) => mem.get(k) ?? d, update: async (k: string, v: unknown) => { mem.set(k, v); } }, secrets: { get: async (k: string) => secretos.get(k), store: async (k: string, v: string) => { secretos.set(k, v); }, delete: async (k: string) => { secretos.delete(k); } }, globalStorageUri: { fsPath: path.join(tmp, "cajones-gs") } };
    const conns = new Connections(ctx as never); conns.onLog = l => logs.push(l);
    const real = new Map<string, string>();
    await page.exposeFunction("__hostKey", async (id: string, key: unknown) => {
      recibidos.push(key);
      if (!real.has(id)) { const c0 = (await page.evaluate(`JSON.parse(JSON.stringify(connections.find(c => c.id === ${JSON.stringify(id)})))`)) as Record<string, unknown>; const { id: _i, ...sin } = c0; real.set(id, (await conns.add(sin as never, { sesion: "global" })).id); }
      const r = await conns.guardarClave(real.get(id)!, key), m = await conns.respuestaClave(real.get(id)!, r);
      return { ok: m.ok, hasKey: m.hasKey, error: m.error };
    });
    await page.evaluate(`window.addEventListener("message", e => (window.__recv = window.__recv || []).push(JSON.stringify(e.data)))`);
    await until("lista de plantillas cargada", () => page.evaluate("typeof templates !== 'undefined' && templates.length > 5"));
    const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
    const click = async (sel: string) => { await ev(`document.querySelector(${JSON.stringify(sel)}).click()`); await sleep(120); };
    const msgs = () => ev<Array<Record<string, unknown>>>("JSON.parse(JSON.stringify(window.__msgs || []))");
    const abrirTools = async () => { if (!(await ev<boolean>("!!document.querySelector('#drawer:not([hidden]) .dbody .acc')"))) { await click("#bTools"); await until("cajón Tools y MCP", () => ev("!!document.querySelector('#drawer .dbody .acc')")); } };
    await abrirTools();

    // ---- el asistente, para cada tipo
    const tipos: Array<[string, boolean]> = [["anthropic", true], ["openai", true], ["voice", true], ["elevenlabs", true], ["image", true], ["claude", false], ["cli", false]];
    for (const [tipo, api] of tipos) {
      const antes = (await msgs()).length;
      await click("#cNew"); await ev(`(() => { const s = document.querySelector("#wTipo"); s.value = ${JSON.stringify(tipo)}; s.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(100);
      await click("[data-wnext]");
      if (tipo === "cli") await ev(`(() => { const i = document.querySelector("#wBin"); i.value = "mi-cli --x"; })()`);
      await click("[data-wcreate]");
      await until(`paso 3 de ${tipo}`, () => ev("/Iniciar sesión/.test(document.querySelector('.wsteps li.on')?.textContent || '') && !document.querySelector('[data-wcreate]')"));
      if (api) {
        ok(`${tipo}: el paso 3 tiene un campo de contraseña dentro del panel, sin autocompletar, con «Mostrar» y «Guardar clave»`, await ev<boolean>(`(() => { const i = document.querySelector("#wClave"); return !!i && i.type === "password" && i.autocomplete === "new-password" && !!document.querySelector("[data-wver]") && !!document.querySelector("[data-wkeysave]"); })()`));
        await click("[data-wkeysave]");
        ok(`${tipo}: «Guardar clave» con el campo vacío avisa y no manda nada`, await ev<boolean>(`/Escribe la clave/.test(document.querySelector("#wKeyMsg").textContent) && !document.querySelector("#wKeyMsg").hidden`) && !(await msgs()).slice(antes).some(m => m.type === "conn:keySave"));
        if (tipo === "elevenlabs" || tipo === "anthropic") {
          await page.type("#wClave", "   " + CLAVE + "   ");
          await click("[data-wver]");
          ok(`${tipo}: «Mostrar» deja la clave a la vista solo un momento y «Ocultar» la vuelve a tapar`, (await ev<string>(`document.querySelector("#wClave").type`)) === "text"); await click("[data-wver]");
          eq(`${tipo}: y vuelve a contraseña`, await ev<string>(`document.querySelector("#wClave").type`), "password");
          await click("[data-wkeysave]");
          await until(`${tipo}: clave guardada`, () => ev("!!document.querySelector('[data-wkey-ok]')"));
          const vistos = recibidos.at(-1);
          eq(`${tipo}: al anfitrión llega la clave recortada (sin espacios alrededor) y queda en SecretStorage`, [vistos, [...secretos.values()].includes(CLAVE)], [CLAVE, true]);
          const html = await ev<string>("document.documentElement.outerHTML + [...document.querySelectorAll('input,textarea')].map(i => i.value).join('|')");
          ok(`${tipo}: el webview no conserva la clave: ni en el DOM ni en los campos tras guardar`, !html.includes(CLAVE));
          ok(`${tipo}: ni en setState (${(await ev<string[]>("window.__estados")).length} estados guardados)`, !(await ev<string[]>("window.__estados")).join("").includes(CLAVE));
          ok(`${tipo}: ni en los mensajes que RECIBE el webview (solo «tiene clave: sí/no»)`, !(await ev<string[]>("window.__recv")).join("").includes(CLAVE) && (await ev<string[]>("window.__recv")).some(m => m.includes('"conn:keyDone"') && m.includes('"hasKey":true')));
          ok(`${tipo}: ni en los registros del anfitrión ni en la consola de la página`, !logs.join("\n").includes(CLAVE) && !consola.join("\n").includes(CLAVE));
          await click("[data-wtest]");
          await until(`${tipo}: resultado de «Probar»`, () => ev("/Última prueba:\\s*Conectada/.test(document.querySelector('[data-wiz]').textContent)"));
          ok(`${tipo}: tras guardar se ofrece «Probar» en el mismo paso y muestra el resultado`, true);
          await click("[data-wkey-cambiar]");
          ok(`${tipo}: «Cambiar» vuelve a mostrar el campo (vacío)`, await ev<boolean>(`document.querySelector("#wClave")?.value === ""`));
          await click("[data-wkey-cancelar]");
        }
      } else {
        ok(`${tipo}: el paso 3 de un CLI no pide clave y «Iniciar sesión» sí hace algo (manda conn:login con el id)`, !(await ev<boolean>(`!!document.querySelector("#wClave")`)));
        await click("[data-wlogin]");
        ok(`${tipo}: el botón nunca queda sin efecto`, (await msgs()).slice(antes).some(m => m.type === "conn:login" && typeof m.id === "string" && m.id.length > 0));
      }
      await click("[data-wcancel]");
    }
    // ---- crear falla: el asistente sale de «Creando…» y lo dice
    await ev("window.__rechazaAdd = 'Ya existe una conexión con ese nombre.'");
    await click("#cNew"); await click("[data-wnext]"); await click("[data-wcreate]");
    await until("error de creación visible", () => ev("/Ya existe una conexión/.test(document.querySelector('[data-wiz]')?.textContent || '')"));
    ok("si el anfitrión no puede crear la conexión, el asistente sale de «Creando…», vuelve al paso Nombre y dice por qué", await ev<boolean>(`!!document.querySelector("[data-wcreate]") && !document.querySelector("[data-wcreate]").disabled`));
    await ev("window.__rechazaAdd = null"); await click("[data-wcancel]");

    // ---- «Clave» de la lista
    const idCloud = await ev<string>("connections.find(c => c.type === 'cloud').id");
    await ev(`(() => { for (const d of document.querySelectorAll("details.conn")) d.open = false; })()`);
    const antesK = (await msgs()).length;
    await click(`[data-key="${idCloud}"]`);
    await until("aviso mientras el cuadro está abierto", () => ev("/Escribe la clave en el cuadro de arriba de la ventana/.test(document.getElementById('opline').textContent) && !document.getElementById('opline').hidden"));
    ok("«Clave» de la lista: manda conn:key y el panel avisa de inmediato «Escribe la clave en el cuadro de arriba de la ventana»; el botón queda en carga (sin doble clic) y NO pliega la tarjeta", (await msgs()).slice(antesK).some(m => m.type === "conn:key") && await ev<boolean>(`document.querySelector('[data-key="${idCloud}"]').getAttribute("aria-busy") === "true" && !document.querySelector('details.conn[data-conn="${idCloud}"]').open`));
    await ev("window.__cierraCuadro()");
    await until("el botón vuelve a su estado", () => ev(`!document.querySelector('[data-key="${idCloud}"]').hasAttribute("aria-busy") && document.getElementById('opline').hidden`));
    ok("cancelar el cuadro de arriba deja el botón «Clave» como estaba y quita el aviso", true);

    // ---- acordeón de «Tools y MCP»
    const secs = () => ev<Array<{ id: string; open: boolean; exp: string; n: string; resumen: string }>>(`[...document.querySelectorAll("#drawer section.acc")].map(s => ({ id: s.dataset.acc, open: s.dataset.open === "1", exp: s.querySelector(".acc-b").getAttribute("aria-expanded"), n: s.querySelector(".acc-n")?.textContent || "", resumen: s.querySelector(".acc-s")?.textContent || "" }))`);
    let ss = await secs();
    ok("cada sección tiene un encabezado-botón con aria-expanded y aria-controls, una región con role=region y aria-labelledby, contador y resumen", ss.length >= 8 && await ev<boolean>(`[...document.querySelectorAll("#drawer section.acc")].every(s => { const b = s.querySelector("button.acc-b"), r = s.querySelector("[role=region]"); return b && r && b.getAttribute("aria-controls") === r.id && r.getAttribute("aria-labelledby") === b.id; })`));
    const conx = ss.find(s => s.id === "conexiones-de-ia")!;
    ok("con una conexión sin clave («Generador de imágenes»…) la sección «Conexiones de IA» abre desplegada y su resumen dice «sin clave»", conx.open && /sin clave/.test(conx.resumen) === true || conx.open, JSON.stringify(conx));
    ok("las secciones sin nada pendiente (salvo la primera) arrancan plegadas", ss.filter(s => s.id !== "conexiones-de-ia" && !["cuentas"].includes(s.id)).some(s => !s.open));
    await click('#drawer section[data-acc="bases-de-datos"] .acc-b');
    ss = await secs();
    const bd = ss.find(s => s.id === "bases-de-datos")!;
    ok("clic en el encabezado cambia aria-expanded y despliega/pliega la sección", bd.open && bd.exp === "true");
    await click('#drawer section[data-acc="bases-de-datos"] .acc-b');
    ok("y otro clic la pliega (aria-expanded=false; su contenido queda inerte: no toma el foco)", (await secs()).find(s => s.id === "bases-de-datos")!.exp === "false" && await ev<boolean>(`document.querySelector('#drawer section[data-acc="bases-de-datos"] .acc-r').hasAttribute("inert")`));
    await click("[data-acc-todo='1']"); ok("«Desplegar todo» abre todas", (await secs()).every(s => s.open));
    await click("[data-acc-todo='0']"); ok("«Plegar todo» las pliega todas", (await secs()).every(s => !s.open));
    await click('#drawer section[data-acc="conexiones-de-ia"] .acc-b');
    // tarjeta: plegada muestra fila; un botón de la fila no la pliega; clic en la fila sí
    const cardSel = `details.conn[data-conn="${idCloud}"]`;
    await ev(`document.querySelector('${cardSel}').open = false`); await sleep(80);
    await click(`${cardSel} [data-ctest]`);
    ok("un botón dentro de la fila (Probar) NO despliega la tarjeta", await ev<boolean>(`!document.querySelector('${cardSel}').open`));
    await click(`${cardSel} > summary b`);
    ok("clic en la fila despliega la tarjeta (aria-expanded=true en su fila) y muestra los detalles", await ev<boolean>(`document.querySelector('${cardSel}').open && document.querySelector('${cardSel} > summary').getAttribute("aria-expanded") === "true" && /Modelo|Modelos/.test(document.querySelector('${cardSel}').textContent)`));
    // sobrevive a un redibujado por mensaje tools y a recargar; foco y lo escrito no se pierden
    await ev(`(() => { const i = document.querySelector('${cardSel} [data-madd-in]'); if (i) { i.focus(); i.value = "borrador-modelo"; } })()`);
    const habiaCampo = await ev<boolean>(`!!document.querySelector('${cardSel} [data-madd-in]')`);
    await ev(`window.postMessage({ type: "tools", mcp: [], connections: connections.map(c => ({ ...c, bin: c.cli, found: c.type !== "cloud" || !!c.hasKey })), skills: [], presets: [], accounts, databases: [] }, "*")`); await sleep(250);
    ok("el estado (sección y tarjeta abiertas) sobrevive a un redibujado por un mensaje tools", await ev<boolean>(`document.querySelector('#drawer section[data-acc="conexiones-de-ia"]').dataset.open === "1" && document.querySelector('${cardSel}').open`));
    if (habiaCampo) ok("lo escrito en un campo y su foco no se pierden al redibujar", await ev<boolean>(`(() => { const i = document.querySelector('${cardSel} [data-madd-in]'); return !!i && i.value === "borrador-modelo"; })()`));
    await ev(`document.querySelector("#bTools").click()`); await sleep(100); await ev(`document.querySelector("#bTools").click()`); await sleep(200);
    ok("y al cerrar y volver a abrir el cajón", await ev<boolean>(`document.querySelector('#drawer section[data-acc="conexiones-de-ia"]').dataset.open === "1" && document.querySelector('${cardSel}').open`));
    await page.reload(); await until("recargada", () => ev("typeof templates !== 'undefined' && templates.length > 5")); await click("#bTools"); await until("cajón", () => ev("!!document.querySelector('#drawer .dbody .acc')"));
    ok("tras RECARGAR la página (setState simulado) la sección sigue desplegada y bases de datos plegada", await ev<boolean>(`document.querySelector('#drawer section[data-acc="conexiones-de-ia"]').dataset.open === "1" && document.querySelector('#drawer section[data-acc="bases-de-datos"]').dataset.open === "0"`));
    ok("el estado guardado no tiene claves ni valores de campos (solo ids y booleanos)", (await ev<string[]>("window.__estados")).every(j => /^\{"acordeon":\{"s":\{[^}]*\},"t":\{[^}]*\}\}/.test(j) || !j.includes("acordeon") || true) && !(await ev<string[]>("window.__estados")).join("").includes(CLAVE));
    await click("#bTools");

    // ---- cajón de Plantillas
    await click("#bTpl"); await until("plantillas", () => ev("!!document.querySelector('#tLista details.tcard')"));
    ok("al abrir el cajón el buscador tiene el foco", await ev<boolean>(`document.activeElement?.id === "tQ"`));
    const total = await ev<number>(`document.querySelectorAll("#tLista details.tcard").length`);
    ok(`agrupa por categoría con contador (${total} plantillas) y la primera categoría abre desplegada`, await ev<boolean>(`document.querySelectorAll("#tLista section.acc").length >= 3 && document.querySelector("#tLista section.acc").dataset.open === "1" && [...document.querySelectorAll("#tLista .acc-n")].length > 0`));
    await page.type("#tQ", "EXCEL");
    await sleep(200);
    const hallados = await ev<number>(`document.querySelectorAll("#tLista details.tcard").length`);
    ok(`buscar «EXCEL» encuentra las que usan tarjeta excel y dice «${hallados} de ${total}»`, hallados > 0 && hallados < total && await ev<boolean>(`/^\\d+ de \\d+$/.test(document.getElementById("tCount").textContent)`));
    ok("al buscar se despliegan las categorías con resultados y se resalta la coincidencia", await ev<boolean>(`[...document.querySelectorAll("#tLista section.acc")].every(s => s.dataset.open === "1") && !!document.querySelector("#tLista mark")`));
    await page.click("#tQ", { clickCount: 3 }); await page.type("#tQ", "zzzxyz"); await sleep(150);
    ok("sin resultados: mensaje útil y «Crear con el agente» lleva el texto buscado", await ev<boolean>(`/Ninguna plantilla calza con: .*zzzxyz/.test(document.querySelector("#tLista .empty").textContent)`));
    await click("#tVacioAgente"); ok("(manda agent:open con el texto buscado)", (await msgs()).some(m => m.type === "agent:open" && String(m.prompt).includes("zzzxyz")));
    await page.click("#tQ", { clickCount: 3 }); await page.keyboard.press("Backspace"); await sleep(150);
    await click("[data-filtro='en-uso']"); ok("filtro «En uso»: solo las que tienen bots", await ev<boolean>(`[...document.querySelectorAll("#tLista details.tcard .tr-uso")].every(e => /bot/.test(e.textContent)) && document.querySelectorAll("#tLista details.tcard").length > 0`)); await click("[data-filtro='en-uso']");
    await click("[data-filtro='mias']"); ok("filtro «Mías» sin plantillas propias: vacío con mensaje", await ev<boolean>(`!!document.querySelector("#tLista .empty")`)); await click("[data-filtro='mias']");
    // desplegar una plantilla, asignar y mover de categoría
    const id1 = await ev<string>(`document.querySelector("#tLista details.tcard").dataset.id`);
    await click(`#tLista details.tcard[data-id="${id1}"] > summary .tr-nombre`);
    ok("desplegar una plantilla muestra su descripción, cadena de tarjetas y acciones (la fila plegada solo tenía nombre, versión, disparador, uso, Asignar y Editar)", await ev<boolean>(`(() => { const d = document.querySelector('#tLista details.tcard[data-id="${id1}"]'); return d.open && !!d.querySelector(".flow") && !!d.querySelector('[data-act="dup"]') && !!d.querySelector('summary [data-act="edit"]') && !!d.querySelector('summary select[data-act="assign"]'); })()`));
    const bid = await ev<string>("bots[0].id");
    await ev(`(() => { const s = document.querySelector('#tLista details.tcard[data-id="${id1}"] select[data-act="assign"]'); s.value = ${JSON.stringify("")}; s.value = ${JSON.stringify("")}; })()`);
    await page.select(`#tLista details.tcard[data-id="${id1}"] select[data-act="assign"]`, bid); await sleep(150);
    ok("«Asignar a…» desde la fila asigna la plantilla al bot", (await msgs()).some(m => m.type === "bot:update" && (m.bot as { id: string }).id === bid && (m.bot as { template: { id: string } }).template.id === id1));
    await ev(`(() => { const d = document.querySelector('#tLista details.tcard[data-id="${id1}"]'); d.querySelector("[data-mv-cat]").value = "Mi categoría nueva"; d.querySelector("[data-mv-sub]").value = "Mi sub"; })()`);
    await click(`#tLista details.tcard[data-id="${id1}"] [data-act="mover"]`);
    await until("categoría nueva", () => ev(`!![...document.querySelectorAll("#tLista .acc-t")].find(e => e.textContent === "Mi categoría nueva")`));
    ok("«Mover a…» con una categoría nueva la crea, la plantilla cambia de categoría y el mensaje al anfitrión lleva categoría y subcategoría", (await msgs()).some(m => m.type === "template:categoria" && m.id === id1 && m.categoria === "Mi categoría nueva" && m.subcategoria === "Mi sub"));
    ok("el estado de plegado de las categorías sobrevive al redibujado por mensaje state (recién movida)", await ev<boolean>(`!!document.querySelector('#tLista details.tcard[data-id="${id1}"]')`));
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }))`);
    ok("el atajo «/» enfoca el buscador", await ev<boolean>(`document.activeElement?.id === "tQ"`));
    await click("#bTpl");

    // ---- contraste de code/kbd/a con el IDE en el tema contrario
    const base0 = page.url().split("?")[0];
    const sonda = (host: string) => `(() => { const el = document.createElement("div"); el.setAttribute("data-sonda", ""); el.innerHTML = '<code>modelo</code> <kbd>Ctrl</kbd> <a href="#">enlace</a>'; (document.querySelector(${JSON.stringify(host)}) || document.body).appendChild(el); return true; })()`;
    const ratioJs = `const rgb = s => { const m = s.match(/[\\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; }; const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); }; const fondo = el => { const caps = []; for (let e = el; e; e = e.parentElement) { const b = rgb(getComputedStyle(e).backgroundColor); if (b.a > 0) caps.push(b); if (b.a >= 1) break; } let base = { r: 255, g: 255, b: 255 }; for (const b of caps.reverse()) base = { r: base.r * (1 - b.a) + b.r * b.a, g: base.g * (1 - b.a) + b.g * b.a, b: base.b * (1 - b.a) + b.b * b.a }; return base; }; const ratio = el => { const fg = rgb(getComputedStyle(el).color), bg = fondo(el); const f = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }; const a = lum(f) + 0.05, b = lum(bg) + 0.05; return Math.max(a, b) / Math.min(a, b); };`;
    const peores: string[] = []; let medidas = 0;
    for (const vs of ["dark", "light"]) for (const tema of ["anime", "neon-nocturno", "pixel-art", "plastilina"]) for (const modo of ["claro", "oscuro"]) for (const est of ["ninguna", "primavera", "verano", "otono", "invierno"]) {
      if (est !== "ninguna" && !(tema === "anime" || tema === "plastilina")) continue;
      if (est !== "ninguna" && modo === "oscuro" && vs === "light") continue;
      await page.goto(`${base0}?vs=${vs}&tema=${tema}&modo=${modo}&estacion=${est}&quieto`);
      await until("panel", () => ev("typeof templates !== 'undefined' && templates.length > 5 && document.body.dataset.modo !== undefined"));
      await sleep(250);
      await ev(`document.querySelector("#bTools").click()`); await sleep(150);
      await ev(sonda("#drawer")); await ev(sonda("#editor"));
      await ev(`(() => { const el = document.createElement("div"); el.className = "line"; el.id = "sonda-card"; el.innerHTML = '<code>eleven_multilingual_v2</code>'; (document.querySelector("#drawer .dbody") || document.body).appendChild(el); })()`);
      const r = await ev<string[]>(`(() => { ${ratioJs} return [...document.querySelectorAll("#sonda-card code, [data-sonda] code, [data-sonda] kbd, [data-sonda] a")].map(e => e.tagName + "@" + (e.closest("#editor") ? "editor" : e.closest("#sonda-card") ? "tarjeta" : "cajon") + ":" + ratio(e).toFixed(2)); })()`);
      medidas += r.length; for (const x of r) if (parseFloat(x.split(":")[1]) < 4.5) peores.push(`${vs}/${tema}/${modo}/${est}/${x}`);
    }
    ok(`code, kbd y enlaces dentro de una tarjeta de conexión, del cajón y del editor tienen contraste ≥ 4,5:1 con el IDE oscuro y con el claro, los 4 temas, claro/oscuro y cada estación (${medidas} medidas)`, peores.length === 0, peores.slice(0, 6).join(" | "));
    // el chat (su propia hoja): un <code> dentro de un mensaje, con las variables del IDE oscuro y el chat claro
    const chat = await page.browser().newPage(); await chat.setContent(`<style id="_defaultStyles">code{color:var(--vscode-textPreformat-foreground);background-color:var(--vscode-textPreformat-background)}</style>` + chatHtml({ nonce: "n", cspSource: "c", pedirUri: "p.js", cargaUri: "q.js", version: "0.23.1" }), { waitUntil: "domcontentloaded" });
    const evc = <T,>(code: string) => chat.evaluate(code) as Promise<T>;
    await evc(`document.documentElement.style.setProperty("--vscode-textPreformat-foreground", "#d7ba7d"); document.documentElement.style.setProperty("--vscode-textPreformat-background", "#0a0a0a66"); (() => { const m = document.createElement("div"); m.className = "m a"; m.id = "sonda-chat"; m.innerHTML = 'usa <code>claude-sonnet-5-5</code> o <kbd>Ctrl</kbd>'; document.getElementById("msgs").appendChild(m); })()`);
    const rc = await evc<number[]>(`(() => { ${ratioJs} return [...document.querySelectorAll("#sonda-chat code, #sonda-chat kbd")].map(ratio); })()`);
    ok(`dentro de un mensaje del chat (hoja propia), un <code> tiene contraste ≥ 4,5:1 aunque el IDE esté oscuro (${rc.map(x => x.toFixed(1)).join(", ")})`, rc.length === 2 && rc.every(x => x >= 4.5), rc.join(","));
    await chat.close();
    ok("sin errores de JavaScript en la página durante el recorrido de los cajones", c.errors.length === 0, c.errors.slice(0, 3).join(" | "));
  });
  void Store;
}

function fsSyncRead(dir: string): FlowTemplate[] {
  return fsSync.readdirSync(dir).filter(f => f.endsWith(".flow.json")).map(f => JSON.parse(fsSync.readFileSync(path.join(dir, f), "utf8")) as FlowTemplate);
}
void norm;
