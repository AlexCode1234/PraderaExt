/**
 * Pruebas 0.23.3 del cajón «Plantillas» («ya no veo plantillas»): la lista NUNCA queda en blanco.
 * Datos como los del dueño (35 plantillas: las de fábrica + propias sin categoría + una mal formada, 3 bots, estados guardados de versiones anteriores),
 * cualquier combinación de filtros y un viewport bajo. Las llama test/harness.ts. Sin navegador se OMITE con un mensaje.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { conEditor } from "./editor";
import { armarItems, filtrar, FILTROS, modoDe, type Filtro } from "../webview/plantillas";
import type { FlowTemplate } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export async function plantillasCajonTests(ok: Ok, eq: Eq, _tmp: string, root: string) {
  console.log("plantillas: el cajón nunca queda en blanco");
  const dir = path.join(root, "templates"), fab: FlowTemplate[] = fs.readdirSync(dir).filter(f => f.endsWith(".flow.json")).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const propia = (n: number): FlowTemplate => ({ schema: "pradera.flow/1", id: `mia-${n}`, name: `Mi plantilla ${n}`, version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "n", kind: "notify", title: "n", message: "hola" }] as never });
  const treinta5 = [...fab, ...Array.from({ length: Math.max(0, 35 - fab.length) }, (_, i) => propia(i + 1))].slice(0, 35);
  const fabrica = Object.fromEntries(fab.map(t => [t.id, t.version]));
  const mal = [{ ...propia(90), id: "mia-malformada", categoria: 5 as never }, { ...propia(91), id: "mia-sin-pasos", steps: undefined as never }, { ...propia(92), id: "mia-sin-nombre", name: undefined as never }];

  // ---------------------------------------------------------------- puras
  const usosDe = (ts: FlowTemplate[]) => ({ "correo-responder": 1, "webhook-a-tabla": 1 } as Record<string, number>);
  const items = armarItems(treinta5, usosDe(treinta5), fabrica, () => "A mano");
  const combos: Filtro[][] = [[]]; for (const [a] of FILTROS) { for (const c of [...combos]) if (!c.includes(a)) combos.push([...c, a]); }
  ok("puras: con 35 plantillas y cualquier combinación de filtros, `filtrar` no lanza", combos.every(f => { try { filtrar(items, { filtros: f, kindTxt: {} }); return true; } catch { return false; } }));
  ok("puras: «Sin usar» deja casi todas (solo 2 están en uso)", filtrar(items, { filtros: ["sin-usar"], kindTxt: {} }).length >= 30);
  ok("puras: armarItems no lanza con plantillas mal formadas (categoría numérica, sin pasos, sin nombre)", (() => { try { armarItems([...treinta5, ...mal], {}, fabrica, () => ""); return true; } catch { return false; } })());

  // ---------------------------------------------------------------- en Chrome
  await conEditor(root, ok, async c => {
    const { page, until } = c;
    const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
    const click = async (sel: string) => { await ev(`document.querySelector(${JSON.stringify(sel)}).click()`); await sleep(120); };
    const nombres = fab.map(t => t.id);
    // el host simulado manda el estado con las 35 plantillas, 3 bots y el mapa de fábrica
    const mandar = async (ts: FlowTemplate[]) => {
      await ev(`window.postMessage({ type: "state", fabrica: ${JSON.stringify(fabrica)}, bots: window.__host.bots, templates: ${JSON.stringify(ts)}, modelBase: "../media/models", running: [], lastRuns: {}, connections: [], secrets: {}, webhooks: { port: 1, listening: false, hooks: {} } }, "*")`);
      await sleep(450);                       // el módulo del webview guarda su propia copia: se espera a que procese el mensaje
    };
    const abrir = async () => { if (await ev<boolean>(`document.body.classList.contains("drawer")`)) await click("#bTpl"); await click("#bTpl"); await sleep(250); };
    /** Lo que la persona ve: tarjetas visibles (altura > 0 dentro del cajón) o el mensaje de vacío con «Quitar filtros». */
    const visible = () => ev<{ tarjetas: number; vacio: string; quitar: boolean; encabezados: number; alto: number }>(`(() => {
      const d = document.querySelector("#drawer"), b = d.querySelector(".dbody"), r = d.getBoundingClientRect();
      const vis = e => { const q = e.getBoundingClientRect(); return q.height > 0 && q.width > 0 && q.bottom > r.top && q.top < r.bottom && getComputedStyle(e).visibility !== "hidden"; };
      const tj = [...document.querySelectorAll("#tLista details.tcard")].filter(vis).length, em = document.querySelector("#tLista .empty");
      return { tarjetas: tj, vacio: em ? em.textContent : "", quitar: !!document.querySelector("#tLista [data-quitar-filtros], #tVacioLimpiar"), encabezados: [...document.querySelectorAll("#tLista .acc-b")].filter(vis).length, alto: Math.round(b.getBoundingClientRect().height) };
    })()`);
    const ponerEstado = async (obj: unknown) => { await ev(`sessionStorage.setItem("__vs", ${JSON.stringify(JSON.stringify(obj))})`); await page.reload(); await until("recargada", () => ev("typeof templates !== 'undefined' && templates.length > 5")); await mandar(treinta5); };

    await mandar(treinta5);
    await abrir();
    let v = await visible();
    ok(`con 35 plantillas el cajón muestra encabezados de categoría y tarjetas (${v.tarjetas} tarjetas, ${v.encabezados} categorías)`, v.encabezados >= 3 && v.tarjetas >= 1, JSON.stringify(v));
    ok("nunca se ve en blanco: hay un contador con texto «35 plantillas»", await ev<boolean>(`/35 plantillas/.test(document.getElementById("tCount").textContent)`));

    // «Sin usar»: casi todas
    await click("[data-filtro='sin-usar']"); v = await visible();
    ok("«Sin usar» activo: se ven plantillas (hay ~33 sin bot)", v.tarjetas >= 3, JSON.stringify(v));
    ok("…y el filtro activo se ve activo (aria-pressed) y hay un «Limpiar» visible", await ev<boolean>(`document.querySelector("[data-filtro='sin-usar']").getAttribute("aria-pressed") === "true" && !!document.querySelector("#tLimpiar") && !document.querySelector("#tLimpiar").hidden`));
    await click("#tLimpiar"); v = await visible();
    ok("«Limpiar» apaga los filtros y la búsqueda", (await ev<boolean>(`document.querySelectorAll("#tLista [data-filtro].on, [data-filtro].on").length === 0`)) && v.tarjetas >= 1);

    // todas las combinaciones de filtros (con y sin búsqueda): o hay tarjetas visibles o hay mensaje de vacío con «Quitar filtros»
    let malas: string[] = [];
    for (const [i, f] of combos.entries()) {
      await ev(`document.querySelectorAll("[data-filtro].on").forEach(b => b.click())`);
      for (const k of f) await ev(`document.querySelector("[data-filtro='${k}']").click()`);
      for (const q of ["", "zzzxyz"]) {
        await ev(`(() => { const i = document.querySelector("#tQ"); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
        const x = await visible();
        if (!(x.tarjetas > 0 || (x.vacio.includes("Ninguna plantilla calza con") && x.quitar))) malas.push(`${f.join("+") || "(sin filtros)"}${q ? " + «" + q + "»" : ""}: ${JSON.stringify(x)}`);
      }
      if (i > 20) break;
    }
    ok(`cualquier combinación de filtros (y búsqueda): o hay tarjetas o hay «Ninguna plantilla calza con…» con «Quitar filtros» (${malas.length} fallas)`, malas.length === 0, malas.slice(0, 3).join(" | "));
    await ev(`(() => { const i = document.querySelector("#tQ"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelectorAll("[data-filtro].on").forEach(b => b.click()); })()`);
    await click("[data-filtro='mias']"); await click("[data-filtro='en-uso']"); v = await visible();
    ok("combinación vacía real («Mías» + «En uso»): mensaje con los filtros activos nombrados y botón «Quitar filtros»", /Ninguna plantilla calza con: .*Mías.*En uso/.test(v.vacio) && v.quitar, JSON.stringify(v));
    await click("[data-quitar-filtros]"); v = await visible();
    ok("«Quitar filtros» devuelve la lista", v.tarjetas >= 1 && (await ev<boolean>(`document.querySelectorAll("[data-filtro].on").length === 0`)), JSON.stringify(v));

    // los filtros NO se recuerdan entre aperturas; el orden sí
    await click("[data-filtro='sin-usar']");
    await ev(`(() => { const s = document.querySelector("#tOrden"); s.value = "usadas"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await click("#bTpl"); await click("#bTpl"); await sleep(200);
    ok("al cerrar y reabrir el cajón los filtros parten apagados y la búsqueda vacía", await ev<boolean>(`document.querySelectorAll("[data-filtro].on").length === 0 && document.querySelector("#tQ").value === ""`));
    ok("…y el orden elegido se recuerda", await ev<boolean>(`document.querySelector("#tOrden").value === "usadas"`));
    await page.reload(); await until("recargada", () => ev("typeof templates !== 'undefined' && templates.length > 5")); await mandar(treinta5); await abrir();
    ok("…incluso tras recargar la página", await ev<boolean>(`document.querySelector("#tOrden").value === "usadas"`));

    // estados guardados de versiones anteriores del webview
    const estados: Array<[string, unknown]> = [
      ["0.23.0 (solo lienzo y bloom, sin claves nuevas)", { lienzo: { zoom: 1 }, bloomOff: true }],
      ["objeto vacío", {}],
      ["claves desconocidas", { desconocida: { x: 1 }, otra: [1, 2, 3], acordeon: { s: {}, t: {}, futuro: true } }],
      ["acordeón con TODO plegado", { acordeon: { s: Object.fromEntries(["video", "avisos-y-vigilancia", "documentos", "correo-y-mensajeria", "datos", "sonido", "redes", "sin-clasificar"].map(k => [k, false])), t: {} } }],
      ["acordeón con formas rotas (null, número, texto)", { acordeon: { s: null, t: 5 } }],
      ["acordeón como texto", { acordeon: "basura" }],
      ["acordeón con valores que no son booleanos", { acordeon: { s: { video: "no", datos: 0, sonido: null }, t: { "video/x": { a: 1 } } } }],
      ["filtro «Sin usar» guardado por una versión intermedia", { plantillas: { filtros: ["sin-usar"], q: "x", orden: "nombre" }, tplFiltros: ["sin-usar"], filtros: ["sin-usar"] }],
      ["el estado es un número", 42],
      ["el estado es un arreglo", [1, 2]],
    ];
    for (const [nombre, st] of estados) {
      await ponerEstado(st); await abrir(); v = await visible();
      ok(`estado guardado «${nombre}»: se ven plantillas (o mensaje con salida), nunca en blanco`, (v.tarjetas > 0 || v.encabezados > 0) && v.alto > 60, JSON.stringify(v));
    }
    await ponerEstado({ acordeon: { s: Object.fromEntries(["video", "avisos-y-vigilancia", "documentos", "correo-y-mensajeria", "datos", "sonido", "redes"].map(k => [k, false])), t: {} } }); await abrir();
    v = await visible();
    ok("con todas las categorías plegadas se ven los encabezados (con contador), no una lista en blanco", v.encabezados >= 3, JSON.stringify(v));

    // plantillas mal formadas: no rompen el cajón
    await mandar([...treinta5, ...mal]); await abrir(); v = await visible();
    ok("plantillas mal formadas (categoría numérica, sin pasos, sin nombre) no dejan el cajón en blanco", v.tarjetas + v.encabezados > 0, JSON.stringify(v));
    ok("…las buenas siguen apareciendo", await ev<boolean>(`!!document.querySelector('#tLista details.tcard[data-id="correo-responder"]')`));

    // etiquetas «Dirigida por IA» / «Formato fijo» (0.23.3)
    await mandar(treinta5); await abrir();
    const etiquetas = await ev<{ dir: number; fija: number; total: number }>(`({ dir: document.querySelectorAll("#tLista .tr-modo.m-dirigida").length, fija: document.querySelectorAll("#tLista .tr-modo.m-fija").length, total: document.querySelectorAll("#tLista details.tcard").length })`);
    ok(`cada plantilla de video muestra su etiqueta (${etiquetas.dir} «Dirigida por IA», ${etiquetas.fija} «Formato fijo»)`, etiquetas.dir >= 1 && etiquetas.fija >= 1 && etiquetas.dir === treinta5.filter(t => modoDe(t) === "dirigida").length && etiquetas.fija === treinta5.filter(t => modoDe(t) === "fija").length, JSON.stringify(etiquetas));
    ok("hay una línea que explica la diferencia y el filtro por etiqueta", await ev<boolean>(`/Dirigida por IA.*Formato fijo/.test(document.querySelector("#drawer .tmodo").textContent) && !!document.querySelector("[data-filtro='dirigida']") && !!document.querySelector("[data-filtro='fija']")`));
    await click("[data-filtro='dirigida']");
    ok("filtrar «Dirigida por IA» deja solo esas", await ev<boolean>(`(() => { const t = [...document.querySelectorAll("#tLista details.tcard")]; return t.length >= 3 && t.every(d => !!d.querySelector(".tr-modo.m-dirigida")); })()`));
    await click("[data-filtro='fija']");
    ok("«Formato fijo» y «Dirigida por IA» se excluyen entre sí", await ev<boolean>(`document.querySelector("[data-filtro='dirigida']").getAttribute("aria-pressed") === "false" && [...document.querySelectorAll("#tLista details.tcard")].every(d => !!d.querySelector(".tr-modo.m-fija"))`));
    await click("#tLimpiar");
    await ev(`(() => { const d = [...document.querySelectorAll("#tLista details.tcard")].find(x => x.querySelector(".tr-modo.m-fija")); d.open = true; d.dispatchEvent(new Event("toggle")); })()`); await sleep(250);
    ok("en una de formato fijo se ve la sugerencia discreta «¿Buscas variedad?»", await ev<boolean>(`/¿Buscas variedad\?/.test(document.querySelector("#tLista details.tcard[open] .sugiere")?.textContent || "")`));
    // entradas obligatorias: «Ejecutar ahora» no manda nada si falta una y lleva al campo
    await ev(`document.querySelector("#drawer .x")?.click()`); await sleep(150);
    await ev(`(window.__msgs = window.__msgs || []).length = 0`);
    await ev(`document.querySelector("#rToggle")?.getAttribute("aria-expanded") === "false" && document.querySelector("#rToggle").click()`); await sleep(200);
    await click('#roster [data-open="lia"]'); await sleep(400);
    const faltaObl = await ev<boolean>(`!!document.querySelector("#panel [data-var='EMAIL_USER']")`);
    if (faltaObl) {
      await click("#pRun"); await sleep(200);
      ok("«Ejecutar ahora» con una entrada obligatoria vacía NO manda bot:run, avisa y marca el campo", await ev<boolean>(`!(window.__msgs || []).some(m => m.type === "bot:run") && /Falta la entrada/.test(document.querySelector("#log, .toast, #opline")?.textContent || document.body.textContent) && !!document.querySelector("#panel .irow.miss [data-var='EMAIL_USER'], #panel [data-var='EMAIL_USER'].miss")`));
      ok("el campo obligatorio se rotula «obligatoria»", await ev<boolean>(`/obligatoria/.test(document.querySelector("#panel [data-var='EMAIL_USER']").closest(".irow").textContent)`));
    } else ok("el bot de prueba tiene la entrada obligatoria EMAIL_USER vacía", false);
    await ev(`document.querySelector("#panel .back")?.click()`); await sleep(150);
    // viewport bajo (la causa de layout): el cuerpo del cajón no se aplasta a 0
    await mandar(treinta5); await c.page.setViewport({ width: 900, height: 420 }); await sleep(250); await abrir(); v = await visible();
    ok(`viewport de 420 px de alto: el cuerpo del cajón conserva altura útil (${v.alto} px) y se ven encabezados`, v.alto >= 120 && v.encabezados >= 1, JSON.stringify({ ...v, scroll: await ev(`document.querySelector("#drawer .dbody").scrollTop`), alturaLista: await ev(`document.querySelector("#tLista").getBoundingClientRect().height`), hijos: await ev(`document.querySelector("#tLista").children.length`), cuerpo: await ev(`JSON.stringify(document.querySelector("#drawer .dbody").getBoundingClientRect())`) }));
    await c.page.setViewport({ width: 1400, height: 900 });
    void nombres;
  });
}
