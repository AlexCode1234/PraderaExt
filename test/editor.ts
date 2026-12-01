/**
 * Pruebas del editor visual en un navegador real (Chrome/Edge instalado, sin cabeza): se abre test/preview.html (el webview con un host
 * simulado) servido desde 127.0.0.1 y se maneja el editor como lo haría una persona.
 *  - «Si este flujo falla»: elegir y cambiar el flujo de error de CADA flujo, que quede guardado y que se vea al reabrir.
 *  - Guardar una plantilla de un solo flujo conserva el nombre (y el id) del flujo.
 * Sin navegador o sin `dist/webview.js` compilado la prueba se OMITE con un mensaje.
 */
import * as http from "node:http";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { findBrowser, launchBrowser, closeBrowser, rmProfile } from "../src/runner/video";
import { validateFlow } from "../src/agent/contract";
import { withFlows, flowsOf, type FlowTemplate, type Flow } from "../src/types";
import { codeHash } from "../src/runner/codeHash";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export async function editorTests(ok: Ok, eq: Eq, root: string) {
  console.log("editor: flujo de error por flujo y nombre del flujo al guardar");
  // ---- la forma que se guarda (sin navegador)
  const steps = [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "s", kind: "notify", title: "n", message: "x" }] as FlowTemplate["steps"];
  const tpl = (name: string): FlowTemplate => ({ schema: "pradera.flow/1", id: "x", name, version: 1, steps });
  const keep = (t: FlowTemplate) => flowsOf(JSON.parse(JSON.stringify(t)) as FlowTemplate).map(f => [f.id, f.name]);
  const one = (id: string, name: string): Flow[] => [{ id, name, steps }];
  eq("un solo flujo con el nombre de la plantilla: se guarda como siempre, solo `steps`", [Object.keys(withFlows(tpl("Informe"), one("principal", "Informe"))).includes("flows"), keep(withFlows(tpl("Informe"), one("principal", "Informe")))], [false, [["principal", "Informe"]]]);
  eq("un solo flujo con OTRO nombre: el nombre se conserva (antes volvía a llamarse como la plantilla)", [keep(withFlows(tpl("Informe"), one("principal", "Revisar facturas"))), withFlows(tpl("Informe"), one("principal", "Revisar facturas")).flows?.length], [[["principal", "Revisar facturas"]], 1]);
  eq("un solo flujo con otro id: el id se conserva (los webhooks y los avisos de Telegram lo usan)", keep(withFlows(tpl("Informe"), one("recibir", "Informe"))), [["recibir", "Informe"]]);
  eq("varios flujos: igual que antes (flows + steps del primero)", [withFlows(tpl("Informe"), [...one("a", "A"), ...one("b", "B")]).flows?.length, withFlows(tpl("Informe"), [...one("a", "A"), ...one("b", "B")]).steps === steps], [2, true]);
  eq("lo guardado con un solo flujo con nombre propio valida", validateFlow(withFlows(tpl("Informe"), one("principal", "Revisar facturas"))), null);
  eq("pasar de 2 flujos a 1 (borrar uno) no pierde el nombre del que queda", keep(withFlows({ ...tpl("Informe"), flows: [...one("a", "A"), ...one("b", "B")] }, one("b", "B"))), [["b", "B"]]);

  // ---- el editor de verdad
  await conEditor(root, ok, async c => {
    const { page, until, saved, openEditor, closeEditor, save, errors } = c;
    const errbar = () => page.evaluate(`(() => { const b = document.querySelector('#editor .ed-errbar'); const s = b && b.querySelector('select'); return { hidden: !b || b.hidden, value: s ? s.value : null, options: s ? [...s.options].map(o => [o.value, o.textContent]) : [], hint: b ? b.querySelector('.ed-errhint')?.textContent ?? '' : '' }; })()`) as Promise<{ hidden: boolean; value: string | null; options: Array<[string, string]>; hint: string }>;
    const tabs = () => page.evaluate("[...document.querySelectorAll('#editor [data-act=tab]')].map(b => b.firstChild.textContent.trim())") as Promise<string[]>;
    const pick = async (value: string) => { await page.select("#editor #ed-errflow", value); await sleep(150); };
    // ---- una plantilla con dos flujos (el principal y «Si algo falla», que es el flujo de error de la plantilla)
    const ID = "sheets-registro";
    const before = (await saved(ID))!;
    eq("la plantilla de prueba trae un flujo de error de la plantilla y ninguno propio", [flowsOf(before).length, before.onError?.flow, flowsOf(before).some(f => f.onError)], [2, "si-falla", false]);
    await openEditor(ID);
    let bar = await errbar();
    eq("la barra «Si este flujo falla» aparece en el flujo principal, con «el de la plantilla» elegido y el otro flujo para escoger", [bar.hidden, bar.value, bar.options.map(o => o[0]), /El de la plantilla: «Si algo falla»/.test(bar.options[0]?.[1] ?? "")], [false, "", ["", "si-falla"], true]);
    ok("avisa qué recibe el flujo de error cuando empieza con «Cuando falla otro flujo»", /trigger\.error/.test(bar.hint) && !/no empieza/.test(bar.hint), bar.hint);
    // en el propio flujo de error no se puede elegir a sí mismo
    await page.evaluate("document.querySelectorAll('#editor [data-act=tab]')[1].click()"); await sleep(200);
    bar = await errbar();
    eq("en el flujo de error no se ofrece a sí mismo", bar.options.map(o => o[0]), ["", "principal"]);
    // un flujo nuevo, con su propio flujo de error
    await page.evaluate("document.querySelector('#editor [data-act=tab-add]').click()"); await sleep(300);
    await page.keyboard.press("Enter"); await sleep(150);                         // acepta el nombre sugerido
    eq("flujo nuevo: 3 pestañas", (await tabs()).length, 3);
    bar = await errbar();
    eq("en el flujo nuevo se ofrecen los otros dos", [bar.hidden, bar.value, bar.options.map(o => o[0])], [false, "", ["", "principal", "si-falla"]]);
    await pick("principal");
    bar = await errbar();
    eq("elegir un flujo de error propio queda elegido; si no empieza con el disparador de error, lo advierte", [bar.value, /no empieza con «Cuando falla otro flujo»/.test(bar.hint)], ["principal", true]);
    await pick("si-falla");
    bar = await errbar();
    eq("cambiarlo a «Si algo falla»: sin advertencia", [bar.value, /no empieza/.test(bar.hint)], ["si-falla", false]);
    await save(ID);
    let after = (await saved(ID))!;
    const fl = flowsOf(after);
    eq("al guardar, el flujo nuevo lleva su flujo de error propio y los demás siguen igual", [fl.length, fl[2].onError, fl[0].onError, fl[1].onError, after.onError], [3, { flow: "si-falla" }, undefined, undefined, { flow: "si-falla" }]);
    eq("lo guardado valida", validateFlow(after), null);
    await closeEditor();

    // ---- al reabrir se ve lo elegido; cambiar a «el de la plantilla» lo quita del archivo
    await openEditor(ID);
    await page.evaluate("document.querySelectorAll('#editor [data-act=tab]')[2].click()"); await sleep(250);
    bar = await errbar();
    eq("al reabrir el editor, el flujo nuevo muestra su flujo de error", bar.value, "si-falla");
    await pick("");
    await save(ID);
    after = (await saved(ID))!;
    eq("volver a «el de la plantilla» borra el flujo de error propio", [flowsOf(after).some(f => f.onError), after.onError], [false, { flow: "si-falla" }]);

    // ---- borrar el flujo al que otro apunta limpia la referencia
    await page.evaluate("document.querySelectorAll('#editor [data-act=tab]')[2].click()"); await sleep(200);
    await pick("principal"); await sleep(100);
    await page.evaluate("document.querySelectorAll('#editor [data-act=tab]')[0].click()"); await sleep(200);
    await page.evaluate("document.querySelector('#editor [data-act=tab-del]')?.click()"); await sleep(200);
    await page.evaluate("document.querySelector('#editor [data-act=tab-del-yes]')?.click()"); await sleep(300);
    eq("tras borrar el flujo principal quedan 2 pestañas", (await tabs()).length, 2);
    await save(ID);
    after = (await saved(ID))!;
    ok("borrar el flujo al que apuntaba otro no deja un flujo de error que ya no existe", flowsOf(after).every(f => !f.onError) && validateFlow(after) === null, JSON.stringify(flowsOf(after).map(f => [f.id, f.onError])));
    await closeEditor();

    // ---- plantilla de un solo flujo: renombrar el flujo y guardar
    const SOLO = "vigia-web";
    const solo = (await saved(SOLO))!;
    eq("la plantilla de un solo flujo no tiene `flows`", [Array.isArray(solo.flows)], [false]);
    await openEditor(SOLO);
    eq("con un solo flujo no hay barra de flujo de error (no hay a quién llamar)", (await errbar()).hidden, true);
    await page.evaluate("document.querySelector('#editor [data-act=tab]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))"); await sleep(250);
    await until("campo de nombre del flujo", () => page.evaluate("!!document.querySelector('#editor .tb-ren')"));
    await page.evaluate("(() => { const i = document.querySelector('#editor .tb-ren'); i.focus(); i.select(); })()");
    await page.keyboard.type("Vigilar precios cada hora"); await page.keyboard.press("Enter"); await sleep(200);
    eq("la pestaña quedó con el nombre nuevo", (await tabs())[0], "Vigilar precios cada hora");
    await save(SOLO);
    const s2 = (await saved(SOLO))!;
    eq("al guardar un solo flujo se conserva su nombre y su id (antes se perdía)", [flowsOf(s2).map(f => [f.id, f.name]), validateFlow(s2)], [[["principal", "Vigilar precios cada hora"]], null]);
    await closeEditor();
    await openEditor(SOLO);
    eq("y al reabrir el editor sigue llamándose así", (await tabs())[0], "Vigilar precios cada hora");
    await closeEditor();

    // ---- tarjeta «Código»: paleta, estado de aprobación (lo decide el host, no el editor), Tab, ejemplos, «Editar en pestaña»
    console.log("editor: tarjeta «Código» y aprobación");
    const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
    const msgs = () => ev<Array<{ type: string; [k: string]: unknown }>>("JSON.parse(JSON.stringify(window.__msgs || []))");
    const stateTxt = () => ev<string>("document.querySelector('#editor [data-cd=state]')?.textContent ?? ''");
    await openEditor("vigia-web");
    const pal = await ev<string[]>("[...document.querySelectorAll('#editor .pl-card[data-act=pal-card] b')].map(b => b.textContent)");
    ok("la paleta ofrece «Código» y «Ejecutar programa»", pal.includes("Código") && pal.includes("Ejecutar programa"), pal.join(","));
    const addCard = async (label: string) => { await ev(`(() => { const b = [...document.querySelectorAll('#editor .pl-card[data-act=pal-card]')].find(x => x.querySelector('b').textContent === ${JSON.stringify(label)}); b.click(); })()`); await until("formulario de la tarjeta", () => ev("!!document.querySelector('#editor .ed-form:not([hidden]) .fm-head')")); await sleep(150); };
    await addCard("Código");
    ok("al agregarla, el formulario trae el código de partida y un campo de código", await ev<boolean>("document.querySelector('#editor .fm-codearea')?.value.includes('return { ok: true }')"));
    eq("estado inicial: Pendiente de aprobación, con la insignia «Cálculo (JS)»", [await stateTxt(), await ev<string>("document.querySelector('#editor .cd-acc')?.textContent")], ["Pendiente de aprobación", "Cálculo (JS)"]);
    const helpTxt = await ev<string>("document.querySelector('#editor .cd-approval .fm-help')?.textContent ?? ''");
    ok("la ayuda no promete aislamiento: dice que la red no se corta y que no es un sandbox", /NO corta la red/.test(helpTxt) && /NO es un aislamiento de seguridad/.test(helpTxt), helpTxt);
    ok("un aviso (no un error) recuerda que está pendiente de aprobación y no bloquea el guardado", await ev<boolean>("[...document.querySelectorAll('#editor .ed-pbtn')].some(b => /aviso/.test(b.textContent))"));
    await ev("document.querySelector('#editor [data-act=code-approve]').click()"); await sleep(200);
    const ap = (await msgs()).filter(m => m.type === "code:approve").at(-1) as { step?: { kind: string; lang: string; code: string } } | undefined;
    ok("«Revisar y aprobar» solo le PIDE el cuadro al host (code:approve con la tarjeta)", ap?.step?.kind === "code" && ap.step.lang === "js");
    eq("y el editor NO cambia el estado por su cuenta: sigue pendiente", await stateTxt(), "Pendiente de aprobación");
    const hash = codeHash(ap!.step as never);
    await ev(`window.postMessage({ type: "code:status", approved: [${JSON.stringify(hash)}], interpreters: { js: { found: true }, ts: { found: true }, python: { found: false, hint: "No encontré Python 3 en este equipo." } } }, "*")`); await sleep(250);
    eq("cuando el host informa la huella aprobada (la misma que calcula el editor), pasa a Aprobado", await stateTxt(), "Aprobado");
    await page.click("#editor .fm-codearea"); await page.keyboard.press("End"); await page.keyboard.type(" "); await sleep(200);
    eq("cambiar un solo carácter del código vuelve a Pendiente", await stateTxt(), "Pendiente de aprobación");
    // Tab sangra
    await ev("(() => { const t = document.querySelector('#editor .fm-codearea'); t.focus(); t.setSelectionRange(0, 0); })()");
    const antes = await ev<string>("document.querySelector('#editor .fm-codearea').value");
    await page.keyboard.press("Tab"); await sleep(120);
    const despues = await ev<string>("document.querySelector('#editor .fm-codearea').value");
    ok("Tab inserta una sangría de 2 espacios en el campo de código (y no salta de campo)", despues === "  " + antes && await ev<boolean>("document.activeElement === document.querySelector('#editor .fm-codearea')"));
    // ejemplos
    await page.select("#editor [data-ft=code-ex]", "iva"); await sleep(250);
    ok("elegir un ejemplo lo agrega al código sin borrar lo escrito", await ev<boolean>("(() => { const v = document.querySelector('#editor .fm-codearea').value; return v.includes('return { ok: true }') && v.includes('const IVA = 0.19'); })()"));
    // editar en pestaña
    await ev("document.querySelector('#editor [data-act=code-tab]').click()"); await sleep(200);
    const ed = (await msgs()).filter(m => m.type === "code:edit").at(-1) as { stepId?: string; lang?: string; code?: string; flow?: string; template?: string } | undefined;
    const area = await ev<string>("document.querySelector('#editor .fm-codearea').value");
    ok("«Editar en pestaña» le pide al host abrir el código (con el borrador actual) como archivo real", ed?.lang === "js" && ed.code === area && !!ed.stepId && ed.template === "vigia-web", JSON.stringify(ed).slice(0, 200));
    await ev(`window.postMessage({ type: "code:changed", template: "vigia-web", flow: ${JSON.stringify(ed!.flow)}, stepId: ${JSON.stringify(ed!.stepId)}, code: "return 123;" }, "*")`); await sleep(300);
    eq("al guardar la pestaña el código vuelve al editor y queda Pendiente (guardar no aprueba)", [await ev<string>("document.querySelector('#editor .fm-codearea').value"), await stateTxt()], ["return 123;", "Pendiente de aprobación"]);
    // lenguaje sin intérprete: aviso claro
    await page.select("#editor #fm-lang", "python"); await sleep(250);
    const py = await ev<{ warn: string; acc: string; code: string }>("({ warn: [...document.querySelectorAll('#editor .fm-err.warn')].map(x => x.textContent).join(' '), acc: document.querySelector('#editor .cd-acc')?.textContent, code: document.querySelector('#editor .fm-codearea').value })");
    ok("Python sin instalar: el editor lo avisa y dice qué hacer; la insignia pasa a «Acceso total»; el código escrito no se pisa", /No encontré Python 3/.test(py.warn) && py.acc === "Acceso total" && py.code === "return 123;", JSON.stringify(py));
    const helpPy = await ev<string>("document.querySelector('#editor .cd-approval .fm-help')?.textContent ?? ''");
    ok("para Python la ayuda dice que corre con TODOS los permisos y que nada lo aísla", /TODOS los permisos/.test(helpPy) && /Nada lo aísla/.test(helpPy), helpPy);
    // ejecutar programa
    await addCard("Ejecutar programa");
    eq("«Ejecutar programa»: campos de programa y argumentos, estado pendiente y «Acceso total»", [await ev<boolean>("!!document.querySelector('#editor [data-f=program]') && !!document.querySelector('#editor [data-f=args]')"), await stateTxt(), await ev<string>("document.querySelector('#editor .cd-acc')?.textContent")], [true, "Pendiente de aprobación", "Acceso total"]);
    await closeEditor();
    await lienzoNavegador(ok, eq, c);                                        // 0.20: lienzo libre, zoom y señales de problema
    await paraleloNavegador(ok, eq, c);                                      // 2026-11-21: manijas «+» en 4 direcciones y paralelo visual
    eq("ningún error de JavaScript en la página durante todo el recorrido", errors, []);
  });
}

/** Solo el recorrido del lienzo (0.20.0): para correrlo aparte, sin el resto de las pruebas del editor. */
export async function editorLienzoSolo(ok: Ok, eq: Eq, root: string) {
  await conEditor(root, ok, async c => {
    await lienzoNavegador(ok, eq, c);
    await paraleloNavegador(ok, eq, c);
    eq("ningún error de JavaScript en la página durante el recorrido del lienzo", c.errors, []);
  });
}

type Pg = Awaited<ReturnType<Awaited<ReturnType<typeof launchBrowser>>["newPage"]>>;
interface Ctx {
  page: Pg; errors: string[];
  until(what: string, fn: () => Promise<unknown>, ms?: number): Promise<unknown>;
  saved(id: string): Promise<FlowTemplate | null>;
  openEditor(id: string): Promise<void>;
  closeEditor(): Promise<void>;
  save(id: string): Promise<void>;
}
/** Abre test/preview.html (el webview con un host simulado) en Chrome/Edge sin cabeza, servido desde 127.0.0.1, y le da a `fn` las herramientas para manejar el editor. Sin navegador o sin dist/webview.js se OMITE. */
export async function conEditor(root: string, ok: Ok, fn: (c: Ctx) => Promise<void>) {
  const exe = findBrowser();
  if (!exe) { console.log("  omitidas  editor en el navegador: no hay Chrome ni Edge en este equipo"); return; }
  if (!fs.existsSync(path.join(root, "dist", "webview.js"))) { console.log("  omitidas  editor en el navegador: falta dist/webview.js (npm run build)"); return; }
  const srv = http.createServer((q, r) => {
    const p = path.join(root, decodeURIComponent((q.url ?? "/").split("?")[0]));
    if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": MIME[path.extname(p)] ?? "application/octet-stream" }); fs.createReadStream(p).pipe(r);
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const live: { browser?: Awaited<ReturnType<typeof launchBrowser>>; profile?: string } = {};
  try {
    const br = await launchBrowser(exe, live, () => false, 60_000, "probar el editor", true);
    const page = await br.newPage();
    await page.setViewport({ width: 1400, height: 900 });
    const errors: string[] = []; page.on("pageerror", e => errors.push(String((e as Error).message)));
    await page.goto(`http://127.0.0.1:${(srv.address() as { port: number }).port}/test/preview.html`);
    const until = async (what: string, fn: () => Promise<unknown>, ms = 15_000) => { const t0 = Date.now(); for (;;) { try { const v = await fn(); if (v) return v; } catch { /* aún no */ } if (Date.now() - t0 > ms) throw new Error(`no apareció: ${what}`); await sleep(100); } };
    await until("lista de plantillas cargada", () => page.evaluate("typeof templates !== 'undefined' && templates.length > 5"));
    const saved = (id: string) => page.evaluate(`JSON.parse(JSON.stringify(templates.find(t => t.id === ${JSON.stringify(id)}) || null))`) as Promise<FlowTemplate | null>;
    const openEditor = async (id: string) => {
      if (!(await page.evaluate("!!document.querySelector('#drawer:not([hidden]) .tcard')"))) { await page.click("#bTpl"); await until("lista de plantillas", () => page.evaluate("!!document.querySelector('#drawer:not([hidden]) .tcard')")); }
      const name = await page.evaluate(`templates.find(t => t.id === ${JSON.stringify(id)}).name`) as string;
      const clicked = await page.evaluate(`(() => { for (const card of document.querySelectorAll('#drawer .tcard')) { if (card.textContent.trim().startsWith(${JSON.stringify(name)})) { const b = [...card.querySelectorAll('button')].find(x => x.textContent.trim() === 'Editar'); if (b) { b.click(); return true; } } } return false; })()`);
      if (!clicked) throw new Error(`no encontré «Editar» de ${name}`);
      await until("editor abierto", () => page.evaluate("!!document.querySelector('#editor .ed-tabs [data-act=tab]')"));
    };
    const closeEditor = async () => { await page.evaluate("document.querySelector('#editor [data-act=close]')?.click()"); await sleep(250); await page.evaluate("document.querySelector('#editor [data-act=close-discard]')?.click()"); await until("editor cerrado", () => page.evaluate("!document.querySelector('#editor .ed-tabs [data-act=tab]')")); };
    const save = async (id: string) => { const v = (await saved(id))!.version; await page.evaluate("document.querySelector('#editor [data-act=save]').click()"); await until("guardado", () => page.evaluate(`(templates.find(t => t.id === ${JSON.stringify(id)}) || {}).version > ${v}`)); };
    await fn({ page, errors, until, saved, openEditor, closeEditor, save });
  } catch (e) {
    ok("editor en el navegador: recorrido completo", false, String((e as Error).message ?? e));
  } finally {
    if (live.browser) await closeBrowser(live.browser);
    if (live.profile) await rmProfile(live.profile);
    await new Promise<void>(r => { srv.close(() => r()); srv.closeAllConnections?.(); });
  }
}

// ================================================================ lienzo libre, zoom y señales de problema (0.20.0)
interface Rect { x: number; y: number; w: number; h: number }
/** Recorrido del lienzo en el navegador: arrastrar tarjetas, zoom, ordenar, quitar posiciones, teclado, señales de las ejecuciones y tarjeta en curso. */
async function lienzoNavegador(ok: Ok, eq: Eq, c: Ctx) {
  const { page, until, saved, openEditor, closeEditor, save } = c;
  console.log("editor: lienzo libre, zoom y señales de problema");
  const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
  const ID = "correo-responder";
  const nodeSel = (id: string) => `#editor .ed-node[data-id="${id}"]`;
  const rectOf = (id: string) => ev<Rect>(`(() => { const r = document.querySelector('${nodeSel(id)}').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  const posOf = (id: string) => ev<{ x: number; y: number }>(`(() => { const n = document.querySelector('${nodeSel(id)}'); return { x: parseFloat(n.style.left), y: parseFloat(n.style.top) }; })()`);
  const order = () => ev<string[]>("[...document.querySelectorAll('#editor .ed-node')].map(n => n.dataset.id)");
  const isFree = () => ev<boolean>("!!document.querySelector('#editor .ed-fl')");
  const scale = () => ev<number>("new DOMMatrix(getComputedStyle(document.querySelector('#editor .ed-stage')).transform).a");
  const pct = () => ev<string>("document.querySelector('#editor [data-act=z-100]')?.textContent.trim() ?? ''");
  const click = async (act: string) => { await ev(`document.querySelector('#editor [data-act=${act}]').click()`); await sleep(160); };
  const overlaps = async () => { const rs = await ev<Rect[]>("[...document.querySelectorAll('#editor .ed-node')].map(n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })"); let n = 0; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (rs[i].x < rs[j].x + rs[j].w - 1 && rs[j].x < rs[i].x + rs[i].w - 1 && rs[i].y < rs[j].y + rs[j].h - 1 && rs[j].y < rs[i].y + rs[i].h - 1) n++; return n; };
  const drag = async (from: { x: number; y: number }, to: { x: number; y: number }, mods: string[] = []) => {
    for (const m of mods) await page.keyboard.down(m);
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    for (let k = 1; k <= 8; k++) { await page.mouse.move(from.x + (to.x - from.x) * k / 8, from.y + (to.y - from.y) * k / 8); await sleep(15); }
    await page.mouse.up(); for (const m of mods.slice().reverse()) await page.keyboard.up(m);
    await sleep(200);
  };
  const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const strip = (t: FlowTemplate) => JSON.stringify(flowsOf(t).map(f => f.steps.map(s => { const { pos: _p, ...rest } = s as unknown as Record<string, unknown>; return rest; })));

  // ---- ejecuciones de mentira del bot Lia (su plantilla es «correo-responder»): la última falla en s2
  await ev(`(() => {
    const t = templates.find(x => x.id === "${ID}"), mk = (id, ago, steps) => ({ id, botId: "lia", template: t.id, templateName: t.name, version: t.version, trigger: "manual", at: new Date(Date.now() - ago * 60000).toISOString(), ms: steps.reduce((a, s) => a + s[2], 0), ok: !steps.some(s => s[1] === "error"), steps: steps.map(([sid, status, ms, error]) => ({ id: sid, title: (t.steps.find(x => x.id === sid) || {}).title || sid, kind: "notify", status, ms, error })) });
    runsDb.lia = [
      mk("rA", 5, [["t", "ok", 3], ["s1", "ok", 1800], ["s2", "error", 4200, "No se encontró el selector «.precio» en la página"]]),
      mk("rB", 60, [["t", "ok", 3], ["s1", "ok", 900], ["s2", "error", 50, "timeout"]]),
      mk("rC", 120, [["t", "ok", 3], ["s1", "ok", 1000], ["s2", "ok", 80], ["s3", "ok", 2000], ["s4", "ok", 100]]),
    ];
  })()`);
  const original = (await saved(ID))!;
  await openEditor(ID);

  // ---- señales de problema sobre las tarjetas y en el encabezado
  await until("señales pintadas", () => ev("!!document.querySelector('#editor .ed-node.sg-error')"));
  eq("la tarjeta que falló en la última ejecución lleva la marca de error (y solo esa)", await ev("[...document.querySelectorAll('#editor .ed-node.sg-error')].map(n => n.dataset.id)"), ["s2"]);
  const sig = await ev<Record<string, string>>("Object.fromEntries([...document.querySelectorAll('#editor .ed-node')].map(n => [n.dataset.id, (n.querySelector('.nd-sig')?.className ?? '') + '|' + (n.querySelector('.nd-sig')?.textContent.trim() ?? '')]))");
  ok("las que corrieron bien dicen cuánto tardaron; la que falló, «falló 2 de 3»; las que no llegaron a correr, «no corrió»", /s-ok\|1,8 s/.test(sig.s1) && /s-error\|falló 2 de 3 · 4,2 s/.test(sig.s2) && /s-nocorrio\|no corrió/.test(sig.s3) && /s-nocorrio/.test(sig.s7), JSON.stringify(sig));
  const rb = await ev<string>("document.querySelector('#editor .ed-runbar')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''");
  ok("el encabezado del flujo resume: hace cuánto, cuánto tardó y en qué tarjeta falló", /última ejecución hace 5 min · tardó 6,0 s · falló en «/.test(rb), rb);
  ok("el aria-label de la tarjeta que falló dice que falló y por qué", await ev<boolean>(`/Última ejecución: falló.*No se encontró el selector/.test(document.querySelector('${nodeSel("s2")} .nd-hit').getAttribute('aria-label'))`));
  eq("el mensaje de error está oculto hasta pasar el cursor", await ev(`getComputedStyle(document.querySelector('${nodeSel("s2")} .nd-tip')).display`), "none");
  { const r = await rectOf("s2"); await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2); await sleep(200); }
  ok("al pasar el cursor por la tarjeta que falló aparece el mensaje de error", await ev<boolean>(`(() => { const t = document.querySelector('${nodeSel("s2")} .nd-tip'); return getComputedStyle(t).display === 'block' && t.textContent.includes('.precio'); })()`));
  eq("la conexión que llega hasta la tarjeta que falló está marcada", await ev("[...document.querySelectorAll('#editor .ed-con.c-fail')].length"), 1);
  eq("el selector de bot ofrece «todos los bots» y los que usan la plantilla", await ev("[...document.querySelectorAll('#editor .ed-runbar select[data-ft=runbot] option')].map(o => o.value)"), ["", "lia"]);
  await page.select("#editor select[data-ft=runbot]", "lia"); await sleep(250);
  eq("al elegir un bot aparece el selector de ejecución, con la última y las anteriores", await ev("[...document.querySelectorAll('#editor .ed-runbar select[data-ft=runpick] option')].map(o => o.value)"), ["", "rA", "rB", "rC"]);
  await page.select("#editor select[data-ft=runpick]", "rC"); await sleep(250);
  eq("elegir una ejecución que terminó bien: ninguna tarjeta queda en error, y el encabezado habla de esa ejecución", [await ev("document.querySelectorAll('#editor .ed-node.sg-error').length"), await ev<boolean>("/^ejecución hace 2 h .* terminó bien/.test(document.querySelector('#editor .ed-runbar .rb-sum').textContent.trim())")], [0, true]);
  await page.select("#editor select[data-ft=runpick]", ""); await page.select("#editor select[data-ft=runbot]", ""); await sleep(250);
  eq("y al volver a «la última» vuelve la marca de error", await ev("document.querySelectorAll('#editor .ed-node.sg-error').length"), 1);
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
  eq("la tarjeta con error pulsa suavemente (animación)", await ev(`getComputedStyle(document.querySelector('${nodeSel("s2")}')).animationName`), "edsigpulse");
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  eq("con «reducir movimiento» el pulso se apaga", await ev(`getComputedStyle(document.querySelector('${nodeSel("s2")}')).animationName`), "none");
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);

  // ---- sin mover nada, guardar deja la plantilla idéntica (no se ensucia con posiciones)
  ok("antes de mover nada no hay lienzo libre", !(await isFree()));
  await save(ID);
  { const t = (await saved(ID))!; eq("guardar sin haber movido ninguna tarjeta: los pasos quedan idénticos y sin `pos`", [JSON.stringify(flowsOf(t)[0].steps), JSON.stringify(flowsOf(original)[0].steps)].map(x => x.includes('"pos"')), [false, false]);
    eq("(mismos pasos que antes de abrir el editor)", JSON.stringify(flowsOf(t)[0].steps), JSON.stringify(flowsOf(original)[0].steps)); }

  // ---- zoom
  eq("zoom inicial: 100 %", [await scale(), await pct()], [1, "100 %"]);
  await click("z-in");
  eq("«+» acerca un 25 %: la escala del lienzo cambia", [await scale(), await pct()], [1.25, "125 %"]);
  await click("z-out"); await click("z-out");
  eq("«−» aleja (125 → 100 → 80 %)", [await scale(), await pct()], [0.8, "80 %"]);
  await click("z-100");
  eq("«100 %» vuelve a la escala natural", await scale(), 1);
  { const r = await ev<Rect>("(() => { const r = document.querySelector('#editor .ed-scroll').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()");
    await ev(`(() => { const s = document.querySelector('#editor .ed-scroll'); s.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, ctrlKey: true, clientX: ${r.x + 400}, clientY: ${r.y + 200}, bubbles: true, cancelable: true })); })()`); await sleep(150);
    ok("Ctrl + rueda acerca el lienzo", (await scale()) > 1.5, String(await scale()));
    await ev(`(() => { const s = document.querySelector('#editor .ed-scroll'); for (let i = 0; i < 12; i++) s.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, ctrlKey: true, clientX: ${r.x + 400}, clientY: ${r.y + 200}, bubbles: true, cancelable: true })); })()`); await sleep(150);
    eq("y alejar nunca baja del 25 %", [await scale(), await pct()], [0.25, "25 %"]);
    await ev(`(() => { const s = document.querySelector('#editor .ed-scroll'); for (let i = 0; i < 30; i++) s.dispatchEvent(new WheelEvent('wheel', { deltaY: -400, ctrlKey: true, clientX: ${r.x + 400}, clientY: ${r.y + 200}, bubbles: true, cancelable: true })); })()`); await sleep(150);
    eq("ni sube del 200 %", [await scale(), await pct()], [2, "200 %"]); }
  eq("con el lienzo más grande que la vista aparece el minimapa, con el cuadro de lo que se ve", await ev("(() => { const m = document.querySelector('#editor .ed-mm'); return !m.hidden && m.querySelectorAll('.mm-n').length === document.querySelectorAll('#editor .ed-node').length && !!m.querySelector('.mm-v'); })()"), true);
  await click("z-fit");
  { const inside = await ev<boolean>("(() => { const v = document.querySelector('#editor .ed-scroll').getBoundingClientRect(); return [...document.querySelectorAll('#editor .ed-node')].every(n => { const r = n.getBoundingClientRect(); return r.left >= v.left - 1 && r.right <= v.right + 1 && r.top >= v.top - 1 && r.bottom <= v.bottom + 1; }); })()");
    ok("«Ajustar a la vista»: todas las tarjetas caben dentro de la vista", inside && (await scale()) <= 1, `${await scale()}`); }
  await click("z-100");

  // ---- los dos gestos: el asa ⠿ cambia el ORDEN de ejecución; arrastrar la tarjeta solo la MUEVE
  console.log("editor: mover tarjetas (arrastrar) y orden de ejecución");
  eq("sin posiciones, cada tarjeta (menos el disparador) trae su asa de orden", await ev("[...document.querySelectorAll('#editor .nd-grip')].length"), 7);
  await ev("document.querySelector('#editor .ed-scroll').scrollTo(0, 0)"); await sleep(100);
  const ord0 = await order();
  eq("el orden inicial es el del flujo", ord0, ["t", "s1", "s2", "s3", "s4", "s5", "s6", "s7"]);
  {
    const gr = await ev<Rect>(`(() => { const r = document.querySelector('${nodeSel("s2")} .nd-grip').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
    const stg = await ev<number>("document.querySelector('#editor .ed-stage').getBoundingClientRect().left");
    await drag(mid(gr), { x: stg + 56 + 224 + 39, y: gr.y + 90 });                      // al hueco entre el disparador y s1
    eq("arrastrar el asa ⠿ sobre un hueco cambia el orden de ejecución (s2 pasa a ir primero) y NO le pone posición", [await order(), await isFree()], [["t", "s2", "s1", "s3", "s4", "s5", "s6", "s7"], false]);
    await click("undo");
    eq("Deshacer devuelve el orden", await order(), ord0);
  }
  {
    const r1 = await rectOf("s1"), ps0 = await posOf("s1");
    await drag(mid(r1), { x: mid(r1).x + 98, y: mid(r1).y + 263 });                     // el cuerpo de la tarjeta: solo la mueve
    const ps1 = await posOf("s1");
    eq("arrastrar el cuerpo de la tarjeta NO cambia el orden de ejecución", await order(), ord0);
    ok("la tarjeta se movió en el lienzo y el flujo pasó a modo libre", (await isFree()) && ps1.y > ps0.y + 200 && ps1.x !== ps0.x, JSON.stringify([ps0, ps1]));
    ok("quedó acomodada a la rejilla de 20 px", ps1.x % 20 === 0 && ps1.y % 20 === 0, JSON.stringify(ps1));
    eq("las demás tarjetas no se movieron (cada una conserva el sitio donde estaba)", [(await posOf("s2")).x, (await posOf("s3")).x], [56 + 2 * 302, 56 + 3 * 302]);
    ok("las conexiones siguen a la tarjeta: hay una curva por cada conexión, con sus «+»", await ev<boolean>("document.querySelectorAll('#editor .ed-fl path.wire').length >= 7 && document.querySelectorAll('#editor .ed-fplus button').length >= 3"));
    ok("la rama «Si algo falla / Sí / No» de la tarjeta «Si…» sigue dibujada y distinguible", await ev<boolean>("document.querySelectorAll('#editor .ed-fl path.w-yes, #editor .ed-fl path.w-no').length >= 1"));
    ok("la conexión que llega a la tarjeta que falló sigue marcada en el lienzo libre", await ev<boolean>("document.querySelectorAll('#editor .ed-fl path.w-fail').length === 1 && document.querySelectorAll('#editor .ed-fl .l-fail').length === 1"));
    await click("undo");
    eq("Deshacer del movimiento vuelve a la línea recta (todo el gesto es un solo paso)", [await isFree(), (await posOf("s1")).x], [false, 56 + 302]);
    await click("redo");
    eq("Rehacer lo vuelve a poner", [await isFree(), (await posOf("s1")).y > ps0.y + 200], [true, true]);
    await drag(mid(await rectOf("s1")), { x: mid(await rectOf("s1")).x + 13, y: mid(await rectOf("s1")).y + 7 }, ["Alt"]);
    const ps2 = await posOf("s1");
    ok("con Alt la tarjeta se mueve libre, sin acomodarse a la rejilla", ps2.x % 20 !== 0 || ps2.y % 20 !== 0, JSON.stringify(ps2));
    await click("undo");
  }
  // ---- Esc cancela un arrastre a medias
  {
    const before = await posOf("s1"), r = await rectOf("s1");
    await page.mouse.move(mid(r).x, mid(r).y); await page.mouse.down(); await page.mouse.move(mid(r).x + 60, mid(r).y + 60, { steps: 5 }); await sleep(80);
    await page.keyboard.press("Escape"); await page.mouse.up(); await sleep(150);
    eq("Esc en medio de un arrastre deja la tarjeta donde estaba", await posOf("s1"), before);
    await ev("document.querySelector('#editor [data-act=close-cancel]')?.click()");
  }

  // ---- selección múltiple y marco
  console.log("editor: selección múltiple");
  await ev("(() => { const b = document.querySelector('#editor [data-act=lz-tidy]'); b.click(); })()"); await sleep(250);    // pasa a modo libre y ordena
  {
    const ids2 = ["s1", "s2"], r1 = await rectOf("s1");
    await page.mouse.click(mid(r1).x, mid(r1).y); await sleep(250);                       // un clic normal elige la tarjeta (y abre su formulario)
    ok("un clic normal elige UNA tarjeta y no deja selección múltiple", (await ev<number>("document.querySelectorAll('#editor .ed-node.msel').length")) === 0 && (await ev<boolean>("!!document.querySelector('#editor .ed-form:not([hidden])')")));
    const r2 = await rectOf("s2");
    await page.keyboard.down("Shift"); await page.mouse.click(mid(r2).x, mid(r2).y); await page.keyboard.up("Shift"); await sleep(150);
    eq("Mayús + clic suma tarjetas a la que ya estaba elegida", await ev("[...document.querySelectorAll('#editor .ed-node.msel')].map(n => n.dataset.id)"), ids2);
    const a0 = await posOf("s1"), b0 = await posOf("s2"), r2b = await rectOf("s2");
    await drag(mid(r2b), { x: mid(r2b).x + 60, y: mid(r2b).y + 40 });
    const a1 = await posOf("s1"), b1 = await posOf("s2");
    ok("arrastrar una de las seleccionadas las mueve a todas, la misma distancia", a1.x - a0.x === b1.x - b0.x && a1.y - a0.y === b1.y - b0.y && (a1.x !== a0.x || a1.y !== a0.y), JSON.stringify([a0, b0, a1, b1]));
    await page.keyboard.press("Escape"); await sleep(100);
    eq("Esc quita la selección múltiple", await ev("document.querySelectorAll('#editor .ed-node.msel').length"), 0);
    await ev("document.querySelector('#editor [data-act=close-cancel]')?.click()");
    // marco: Mayús + arrastrar en el fondo, alrededor de s3 y s4
    const q3 = await rectOf("s3"), q4 = await rectOf("s4");
    const x0 = Math.min(q3.x, q4.x) - 14, y0 = Math.min(q3.y, q4.y) - 14, x1 = Math.max(q3.x + q3.w, q4.x + q4.w) + 10, y1 = Math.max(q3.y + q3.h, q4.y + q4.h) + 10;
    const bg = await ev<boolean>(`(() => { const e = document.elementFromPoint(${x0}, ${y0}); return !!e && !e.closest('.ed-node') && !e.closest('button'); })()`);
    if (bg) {
      await drag({ x: x0, y: y0 }, { x: x1, y: y1 }, ["Shift"]);
      const got = await ev<string[]>("[...document.querySelectorAll('#editor .ed-node.msel')].map(n => n.dataset.id)");
      ok("un marco (Mayús + arrastrar el fondo) selecciona las tarjetas que toca", got.includes("s3") && got.includes("s4"), JSON.stringify(got));
      await page.keyboard.press("Escape"); await sleep(100); await ev("document.querySelector('#editor [data-act=close-cancel]')?.click()");
    } else ok("marco de selección: el punto de partida cae sobre una tarjeta (no se pudo probar en esta disposición)", true);
  }

  // ---- ordenar y quitar posiciones
  console.log("editor: ordenar y quitar posiciones");
  await click("lz-tidy");
  { const nodes = await order(); const ys = await Promise.all(nodes.map(id => posOf(id)));
    ok("«Ordenar» (vertical): ninguna tarjeta pisa a otra, todas en la rejilla, y el flujo baja de arriba hacia abajo", (await overlaps()) === 0 && ys.every(p => p.x % 20 === 0 && p.y % 20 === 0) && ys[nodes.length - 1].y > ys[0].y && ys[1].y > ys[0].y, JSON.stringify(ys));
    eq("«Ordenar» no cambia el orden de ejecución", await order(), ord0);
    const iff = ys[2], a = ys[3], b = ys[4], no = ys[7];
    ok("la tarjeta «Si…» abre sus ramas: lo que sigue queda en capas posteriores, en orden", a.y > iff.y && b.y > a.y, JSON.stringify([iff, a, b]));
    ok("«Sí» y «No» (s3 y s7) quedan en la misma capa, lado a lado", no.y === a.y && no.x !== a.x, JSON.stringify([a, no])); }
  await page.select("#editor .ed-lz select[data-ft=lzdir]", "h"); await sleep(100);
  await click("lz-tidy");
  { const nodes = await order(); const ps = await Promise.all(nodes.map(id => posOf(id)));
    ok("«Ordenar» horizontal: avanza de izquierda a derecha y sin solapes", (await overlaps()) === 0 && ps[nodes.length - 1].x > ps[0].x && ps[1].x > ps[0].x && ps.every(p => p.x % 20 === 0 && p.y % 20 === 0), JSON.stringify(ps));
    eq("el orden de ejecución tampoco cambió", await order(), ord0); }
  // ---- teclado: flechas mueven la tarjeta enfocada; Mayús = paso grande; Ctrl+Z deshace
  console.log("editor: teclado y accesibilidad del lienzo");
  {
    await page.focus(`${nodeSel("s1")} .nd-hit`);
    const p0 = await posOf("s1");
    await page.keyboard.press("ArrowRight"); await sleep(120);
    const p1 = await posOf("s1");
    eq("en el lienzo libre, la flecha derecha mueve la tarjeta enfocada 20 px", [p1.x - p0.x, p1.y - p0.y], [20, 0]);
    await page.keyboard.down("Shift"); await page.keyboard.press("ArrowDown"); await page.keyboard.up("Shift"); await sleep(120);
    eq("con Mayús el paso es de 100 px", [(await posOf("s1")).x - p1.x, (await posOf("s1")).y - p1.y], [0, 100]);
    ok("la tarjeta sigue enfocada tras moverla (se puede seguir con el teclado)", await ev<boolean>(`document.activeElement && document.activeElement.closest('.ed-node')?.dataset.id === 's1'`));
    await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await sleep(150);
    ok("Ctrl+Z deshace el movimiento con teclado (las flechas seguidas se juntan en un solo paso)", (await posOf("s1")).x === p0.x && (await posOf("s1")).y === p0.y, JSON.stringify(await posOf("s1")));
    eq("el orden sigue igual tras mover con el teclado", await order(), ord0);
    const al = await ev<string>(`document.querySelector('${nodeSel("s1")} .nd-hit').getAttribute('aria-label')`);
    ok("cada tarjeta se anuncia con su lugar, sus señales y cómo moverla y reordenarla", /Tarjeta 2 de 8/.test(al) && /Alt\+flechas para cambiar su orden de ejecución/.test(al) && /Última ejecución/.test(al), al);
    ok("los botones del lienzo tienen nombre accesible", await ev<boolean>("[...document.querySelectorAll('#editor .ed-lz button')].every(b => (b.getAttribute('aria-label') || b.textContent).trim().length > 0)"));
    ok("el lienzo explica en una frase que mover no cambia el orden", await ev<boolean>("/no cambia el orden/.test(document.querySelector('#editor .ed-scroll').getAttribute('aria-label')) || /solo cambia dónde se ve/.test(document.querySelector('#editor .lz-hint').textContent)"));
    await page.focus(`${nodeSel("s2")} .nd-hit`); await page.keyboard.down("Alt"); await page.keyboard.press("ArrowLeft"); await page.keyboard.up("Alt"); await sleep(150);
    eq("Alt + flecha izquierda en s2 la pasa antes de s1 en el orden de ejecución, sin tocar su lugar en el lienzo", [(await order()).slice(0, 3), await isFree()], [["t", "s2", "s1"], true]);
    await click("undo");
  }
  // ---- guardar con posiciones: viajan en la plantilla, el orden no cambia, valida
  {
    await save(ID);
    const t = (await saved(ID))!, steps = flowsOf(t)[0].steps;
    ok("al guardar, cada tarjeta lleva su `pos` con números", steps.every(s => typeof s.pos?.x === "number" && typeof s.pos?.y === "number"), JSON.stringify(steps.map(s => s.pos)));
    eq("el orden de ejecución guardado es el de siempre", steps.map(s => s.id), ord0);
    eq("lo guardado valida (pos es solo visual)", validateFlow(t), null);
    eq("quitando `pos`, los pasos son idénticos a los originales (moverlas no tocó nada más)", strip(t), strip(original));
  }
  // ---- «Quitar posiciones» vuelve a la línea recta y lo guardado vuelve a ser idéntico
  await click("lz-flat");
  eq("«Quitar posiciones»: vuelve a la línea recta, mismo orden", [await isFree(), await order(), await ev("document.querySelector('#editor [data-act=lz-flat]').disabled")], [false, ord0, true]);
  await save(ID);
  { const t = (await saved(ID))!; eq("guardado tras quitar las posiciones: idéntico a la plantilla original, sin ninguna `pos`", [JSON.stringify(flowsOf(t)[0].steps), JSON.stringify(flowsOf(t)[0].steps).includes('"pos"')], [JSON.stringify(flowsOf(original)[0].steps), false]); }

  // ---- tarjetas nuevas en el lienzo libre
  await click("lz-tidy");
  {
    const n0 = (await order()).length;
    await ev(`(() => { const b = [...document.querySelectorAll('#editor .pl-card[data-act=pal-card]')].find(x => x.querySelector('b').textContent === 'Código'); b.click(); })()`); await sleep(300);
    const o2 = await order();
    ok("una tarjeta agregada con el lienzo libre abierto recibe un sitio libre (sin pisar a ninguna)", o2.length === n0 + 1 && (await overlaps()) === 0 && Object.values(await posOf(o2.find(id => !ord0.includes(id))!)).every(v => Number.isFinite(v)), JSON.stringify(o2));
    await ev("document.querySelector('#editor .ed-form [data-act=form-close]')?.click()");
  }

  // ---- tarjeta en curso, en vivo
  console.log("editor: tarjeta en curso en vivo");
  {
    const send = (e: string) => ev(`window.postMessage({ type: "event", event: ${e} }, "*")`);
    await send(`{ type: "run:start", botId: "lia", templateId: "${ID}", total: 8, trigger: "manual" }`);
    await send(`{ type: "run:step", botId: "lia", index: 2, total: 8, step: { id: "s2", kind: "logic", title: "x" }, status: "start" }`); await sleep(200);
    eq("mientras un bot ejecuta la plantilla, la tarjeta en curso se resalta", await ev("[...document.querySelectorAll('#editor .ed-node.live')].map(n => n.dataset.id)"), ["s2"]);
    ok("y el encabezado dice quién la ejecuta y en qué tarjeta va", await ev<boolean>("/Lia está ejecutando esta plantilla: «/.test(document.querySelector('#editor .ed-runbar .rb-live')?.textContent ?? '')"));
    await send(`{ type: "run:step", botId: "lia", index: 3, total: 8, step: { id: "s3", kind: "ai", title: "y" }, status: "start" }`); await sleep(150);
    eq("al pasar a la siguiente tarjeta, el resalte la sigue", await ev("[...document.querySelectorAll('#editor .ed-node.live')].map(n => n.dataset.id)"), ["s3"]);
    await send(`{ type: "run:start", botId: "hom", templateId: "otra-cosa", total: 2, trigger: "manual" }`);
    await send(`{ type: "run:step", botId: "hom", index: 1, total: 2, step: { id: "s5", kind: "logic", title: "z" }, status: "start" }`); await sleep(150);
    eq("un bot que ejecuta OTRA plantilla no resalta nada aquí", await ev("[...document.querySelectorAll('#editor .ed-node.live')].map(n => n.dataset.id)"), ["s3"]);
    await send(`{ type: "run:end", botId: "lia", ok: true }`); await send(`{ type: "run:end", botId: "hom", ok: true }`); await sleep(200);
    eq("al terminar la ejecución el resalte desaparece", await ev("document.querySelectorAll('#editor .ed-node.live').length"), 0);
  }

  // ---- el zoom se recuerda por plantilla (no vive dentro de la plantilla)
  {
    await click("z-100"); await click("z-in"); await click("z-in");
    const z = await pct(); await sleep(350);
    await closeEditor(); await openEditor(ID);
    eq("al reabrir la plantilla se recupera el zoom que tenía", await pct(), z);
    ok("y el zoom NO viaja dentro de la plantilla guardada", !JSON.stringify(await saved(ID)).includes('"zoom"') && !JSON.stringify(await saved(ID)).includes('"sx"'));
    await click("z-100");
  }
  await closeEditor();
}


// ================================================================ agregar en todas las direcciones y paralelo visual (2026-11-21)
/**
 * En el navegador: las 4 manijas «+» de cada tarjeta (delante, detrás, arriba, abajo), envolver en un «En paralelo», agregar ramas, carriles con su nombre editable,
 * el formulario con controles (sin textarea JSON), lo que NO se puede (explicado en español) y las ramas que corren a la vez se ven activas juntas.
 * Deja una captura del lienzo en `PRADERA_CAPTURAS` (por defecto ~/Pradera/laboratorio) si esa carpeta existe.
 */
async function paraleloNavegador(ok: Ok, eq: Eq, c: Ctx) {
  const { page, until, saved, openEditor, closeEditor, save } = c;
  console.log("editor: manijas «+» en todas las direcciones y paralelo visual");
  const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
  const ID = "paralelo-demo", nodeSel = (id: string) => `#editor .ed-node[data-id="${id}"]`;
  const order = () => ev<string[]>("[...document.querySelectorAll('#editor .ed-node')].map(n => n.dataset.id)");
  const lanes = () => ev<string[]>("[...document.querySelectorAll('#editor .ed-lane .ln-in')].map(i => i.value)");
  const status = () => ev<string>("document.querySelector('#editor .ed-status')?.textContent ?? ''");
  const notif = (id: string, title: string) => ({ id, kind: "notify", op: "ide", channel: "ide", title, message: title });
  const demo = { schema: "pradera.flow/1", id: ID, name: "Paralelo demo", version: 1, steps: [{ id: "t", kind: "trigger", trigger: "manual", title: "Inicio" }, notif("s1", "Preparar"), notif("s2", "Imágenes"), notif("s3", "Música"), notif("s4", "Juntar y avisar")] };
  await ev(`(() => { templates.push(${JSON.stringify(demo)}); bots.find(b => b.id === "lia").template = { id: "${ID}", version: 1 }; state(); })()`);
  await openEditor(ID);
  const hover = async (id: string) => { const r = await ev<{ x: number; y: number }>(`(() => { const r = document.querySelector('${nodeSel(id)} .nd-hit').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); await page.mouse.move(r.x, r.y); await sleep(220); };
  const agrega = async (id: string, dir: string, carta = "Esperar") => {
    await ev(`document.querySelector('${nodeSel(id)} .nd-add[data-d=${dir}]').click()`); await sleep(150);
    const hay = await ev<boolean>(`!!document.querySelector('#editor .ed-pop')`); if (!hay) throw new Error(`no se abrió la lista de tarjetas (${id} ${dir})`);
    await ev(`(() => { const b = [...document.querySelectorAll('#editor .ed-pop .pl-card')].find(x => x.querySelector('b').textContent === ${JSON.stringify(carta)}); b.click(); })()`); await sleep(250);
  };

  // ---- las manijas: 4 en cada tarjeta (el disparador, solo «delante»), visibles al pasar el mouse
  eq("cada tarjeta tiene 4 manijas «+» (delante, detrás, arriba, abajo); el disparador solo «delante»", [await ev("[...document.querySelectorAll('" + nodeSel("s2") + " .nd-add')].map(b => b.dataset.d).sort()"), await ev("[...document.querySelectorAll('" + nodeSel("t") + " .nd-add')].map(b => b.dataset.d)")], [["back", "down", "fwd", "up"], ["fwd"]]);
  eq("sin pasar el mouse las manijas están ocultas", await ev(`getComputedStyle(document.querySelector('${nodeSel("s3")} .nd-add')).opacity`), "0");
  await hover("s2");
  eq("al pasar el mouse por la tarjeta se ven las 4", await ev(`[...document.querySelectorAll('${nodeSel("s2")} .nd-add')].map(b => getComputedStyle(b).opacity)`), ["1", "1", "1", "1"]);
  ok("cada manija dice en su etiqueta qué hace (accesible)", await ev<boolean>(`[...document.querySelectorAll('${nodeSel("s2")} .nd-add')].every(b => /«Imágenes»/.test(b.getAttribute('aria-label')))`));
  await ev(`document.querySelector('${nodeSel("s2")} .nd-hit').focus()`); await page.keyboard.press("Tab");
  ok("con el teclado: al enfocar la tarjeta (Tab) las manijas se muestran y se puede llegar a ellas", await ev<boolean>(`(() => { const a = document.activeElement; return !!a && !!a.closest('${nodeSel("s2")}') && getComputedStyle(document.querySelector('${nodeSel("s2")} .nd-add')).opacity === '1'; })()`));

  // ---- delante y detrás
  await agrega("s2", "fwd");
  eq("«delante» de Imágenes: la nueva queda después de ella, en su camino", await order(), ["t", "s1", "s2", "s5", "s3", "s4"]);
  await agrega("s3", "back");
  eq("«detrás» de Música: la nueva queda antes de ella", await order(), ["t", "s1", "s2", "s5", "s6", "s3", "s4"]);

  // ---- abajo de una tarjeta suelta: la envuelve en un «En paralelo»
  await agrega("s3", "down");
  eq("«abajo» de una tarjeta que no está en un paralelo: la envuelve en un «En paralelo» nuevo (esta = rama 1, la nueva = rama 2)", await order(), ["t", "s1", "s2", "s5", "s6", "s8", "s3", "s7", "s4"]);
  ok("el flujo pasa al lienzo por capas y dibuja un carril por rama, con su nombre", (await ev<boolean>("!!document.querySelector('#editor .ed-fl')")) && (await lanes()).join("|") === "Rama 1|Rama 2", (await lanes()).join("|"));
  ok("el paralelo queda antes que las ramas, y cada rama en su carril: lado a lado (sin pisarse)", await ev<boolean>(`(() => { const r = id => document.querySelector('#editor .ed-node[data-id="' + id + '"]').getBoundingClientRect(); const p = r("s8"), a = r("s3"), b = r("s7"), j = r("s4"); return p.bottom <= a.top + 1 && Math.abs(a.top - b.top) < 2 && Math.abs(a.left - b.left) > 200 && j.top >= a.bottom - 1; })()`));
  // arriba de una tarjeta que YA está en un paralelo: agrega una rama arriba de la suya
  await agrega("s7", "up");
  eq("«arriba» de una tarjeta de un paralelo: agrega una rama nueva encima de la suya (3 carriles)", [await order(), await lanes()], [["t", "s1", "s2", "s5", "s6", "s8", "s3", "s9", "s7", "s4"], ["Rama 1", "Rama 3", "Rama 2"]]);
  // lo que no se puede: se explica en español y no cambia nada
  await agrega("s4", "down");
  ok("envolver la última tarjeta no se puede: lo dice y no cambia el flujo", (await status()).includes("última del flujo") && (await order()).length === 10, await status());

  // ---- carril editable
  await ev(`(() => { const i = document.querySelectorAll('#editor .ed-lane .ln-in')[1]; i.value = "Música"; i.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(250);
  eq("renombrar una rama desde su carril", await lanes(), ["Rama 1", "Música", "Rama 2"]);
  await ev(`(() => { const i = document.querySelectorAll('#editor .ed-lane .ln-in')[2]; i.value = "Música"; i.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(250);
  ok("un nombre repetido se rechaza y lo explica", (await lanes()).join("|") === "Rama 1|Música|Rama 2" && (await status()).includes("Ya hay otra rama llamada"), await status());

  // ---- formulario del paralelo: controles, sin textarea JSON
  await ev(`document.querySelector('${nodeSel("s8")} .nd-hit').click()`); await sleep(300);
  eq("el formulario muestra una fila por rama (nombre + dónde empieza) y NO el textarea JSON suelto", [await ev("document.querySelectorAll('#editor .ed-form .fm-rama').length"), await ev("!!document.querySelector('#editor .ed-form textarea[data-f=ramas]')"), await ev("!!document.querySelector('#editor .ed-form details.fm-adv textarea[data-rjson]')")], [3, false, true]);
  eq("el JSON queda solo como vista avanzada, cerrada", await ev("document.querySelector('#editor .ed-form details.fm-adv').open"), false);
  ok("estan «Ramas a la vez» (max) y «Si una rama falla» (alFallar)", await ev<boolean>("!!document.querySelector('#editor .ed-form [data-f=max]') && !!document.querySelector('#editor .ed-form [data-f=alFallar]')"));
  await ev(`document.querySelectorAll('#editor .ed-form .fm-rama [data-act=rama-del]')[1].click()`); await sleep(300);
  eq("quitar una rama (con 3): se va con sus tarjetas y quedan 2 carriles", [await lanes(), await order()], [["Rama 1", "Rama 2"], ["t", "s1", "s2", "s5", "s6", "s8", "s3", "s7", "s4"]]);
  ok("con 2 ramas ya no se puede quitar ninguna (el botón se desactiva y explica por qué)", await ev<boolean>("[...document.querySelectorAll('#editor .ed-form .fm-rama [data-act=rama-del]')].every(b => b.disabled && /necesita 2 ramas/.test(b.title))"));
  await ev(`(() => { document.querySelector('#editor .ed-form [data-act=rama-add]').click(); })()`); await sleep(200);
  await ev(`(() => { const b = [...document.querySelectorAll('#editor .ed-pop .pl-card')].find(x => x.querySelector('b').textContent === "Esperar"); b.click(); })()`); await sleep(300);
  eq("«Agregar rama» del formulario: rama nueva al final", await lanes(), ["Rama 1", "Rama 2", "Rama 3"]);

  // ---- vista avanzada (JSON): un JSON roto no cambia nada y dice por qué
  await ev(`document.querySelector('#editor .ed-form details.fm-adv').open = true`);
  await ev(`(() => { const t = document.querySelector('#editor .ed-form textarea[data-rjson]'); t.value = "[{"; t.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(250);
  ok("JSON roto en la vista avanzada: no cambia nada y avisa", (await lanes()).length === 3 && (await status()).includes("JSON de las ramas no es válido"), await status());

  // ---- ramas que corren a la vez se ven activas juntas
  {
    const send = (e: string) => ev(`window.postMessage({ type: "event", event: ${e} }, "*")`);
    const vivas = () => ev<string[]>("[...document.querySelectorAll('#editor .ed-node.live')].map(n => n.dataset.id).sort()");
    await send(`{ type: "run:start", botId: "lia", templateId: "${ID}", total: 9, trigger: "manual" }`);
    await send(`{ type: "run:step", botId: "lia", index: 5, total: 9, step: { id: "s8", kind: "logic", title: "En paralelo" }, status: "start" }`);
    await send(`{ type: "run:step", botId: "lia", index: 6, total: 9, step: { id: "s3", kind: "notify", title: "Música" }, status: "start", rama: "Rama 1" }`);
    await send(`{ type: "run:step", botId: "lia", index: 7, total: 9, step: { id: "s7", kind: "notify", title: "Avisar" }, status: "start", rama: "Rama 2" }`); await sleep(250);
    eq("dos ramas corriendo a la vez: sus tarjetas (y el paralelo) se ven activas al mismo tiempo", await vivas(), ["s3", "s7", "s8"]);
    eq("y los carriles de las dos ramas también se encienden", await ev("document.querySelectorAll('#editor .ed-lane.live').length"), 2);
    ok("el encabezado dice qué corre y en qué rama", await ev<boolean>("/Lia está ejecutando esta plantilla/.test(document.querySelector('#editor .ed-runbar .rb-live')?.textContent ?? '') && /rama Rama 1/.test(document.querySelector('#editor .ed-runbar .rb-live')?.textContent ?? '')"));
    await send(`{ type: "run:step", botId: "lia", index: 6, total: 9, step: { id: "s3", kind: "notify", title: "Música" }, status: "ok", detail: "3 ms", rama: "Rama 1" }`); await sleep(200);
    eq("cuando una rama termina deja de verse activa; la otra sigue", await vivas(), ["s7", "s8"]);
    await send(`{ type: "run:end", botId: "lia", ok: true }`); await sleep(250);
    eq("al terminar la ejecución no queda nada activo", [await vivas(), await ev("document.querySelectorAll('#editor .ed-lane.live').length")], [[], 0]);
  }

  // ---- guardar: queda un flujo válido con el paralelo
  await save(ID);
  { const t = (await saved(ID))!, st = flowsOf(t)[0].steps as unknown as Array<Record<string, unknown>>, p = st.find(s => s.op === "paralelo");
    eq("guardado: la plantilla valida y trae el «En paralelo» con 3 ramas que se juntan en «Juntar y avisar»", [validateFlow(t), (p?.ramas as unknown[] | undefined)?.length, p?.luego], [null, 3, "s4"]); }
  await closeEditor();

  // ---- capturas del lienzo con un flujo de verdad: tres ramas a la vez (lado a lado, una sobre otra y ejecutándose)
  const nt = (id: string, title: string) => ({ id, kind: "notify", op: "ide", channel: "ide", title, message: title });
  const video = { schema: "pradera.flow/1", id: "paralelo-video", name: "Video con ramas", version: 1, steps: [{ id: "t", kind: "trigger", trigger: "manual", title: "Inicio" }, nt("s1", "Preparar el guion"),
    { id: "s2", kind: "logic", op: "paralelo", title: "En paralelo", ramas: [{ label: "Imágenes", desde: "s3" }, { label: "Música", desde: "s5" }, { label: "Subtítulos", desde: "s6" }], luego: "s7", max: 4, alFallar: "detener" },
    nt("s3", "Generar imágenes"), nt("s4", "Montar las escenas"), nt("s5", "Elegir la música"), nt("s6", "Crear los subtítulos"), nt("s7", "Unir y exportar el video"), nt("s8", "Avisar que terminó")] };
  await ev(`(() => { templates.push(${JSON.stringify(video)}); bots.find(b => b.id === "lia").template = { id: "paralelo-video", version: 1 }; state(); })()`);
  await openEditor("paralelo-video");
  eq("un flujo escrito a mano con un «En paralelo» abre sin problemas: 3 carriles con el nombre de cada rama", [await lanes(), await ev<number>("document.querySelectorAll('#editor .ed-form .fm-err:not([hidden])').length")], [["Imágenes", "Música", "Subtítulos"], 0]);
  const carpeta = process.env.PRADERA_CAPTURAS ?? path.join(os.homedir(), "Pradera", "laboratorio");
  const captura = async (archivo: string, pasa = "") => {
    await ev("document.querySelector('#editor [data-act=z-fit]').click()"); await sleep(400);
    if (pasa) await hover(pasa);
    const box = await ev<{ x: number; y: number; width: number; height: number }>("(() => { const r = document.querySelector('#editor .ed-scroll').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()");
    if (fs.existsSync(carpeta)) await page.screenshot({ path: path.join(carpeta, archivo), clip: box } as never);
    return fs.existsSync(path.join(carpeta, archivo));
  };
  const centrado = () => ev<number[]>(`(() => { const c = id => { const r = document.querySelector('#editor .ed-node[data-id="' + id + '"]').getBoundingClientRect(); return r.left + r.width / 2; }; return [c("s2"), (c("s3") + c("s5") + c("s6")) / 3, c("s7")].map(Math.round); })()`);
  { const [p, m, l] = await centrado(); ok("en el lienzo vertical el «En paralelo» y su «luego» quedan centrados sobre y bajo las ramas", Math.abs(p - m) <= 2 && Math.abs(l - m) <= 2, `${p} ${m} ${l}`); }
  const hecha = await captura("lienzo-paralelo.png", "s5");
  ok(`captura del lienzo con un paralelo (lado a lado) en ${carpeta}`, hecha || !fs.existsSync(carpeta), hecha ? "guardada" : "carpeta inexistente: omitida");
  await ev(`(() => { const s = document.querySelector('#editor select[data-ft=lzdir]'); s.value = "h"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(150);
  await ev("document.querySelector('#editor [data-act=lz-tidy]').click()"); await sleep(300);
  ok("«Ordenar» con dirección horizontal: las ramas quedan una sobre otra, entre el paralelo y su «luego»", await ev<boolean>(`(() => { const r = id => document.querySelector('#editor .ed-node[data-id="' + id + '"]').getBoundingClientRect(); const a = r("s3"), b = r("s5"), d = r("s6"), p = r("s2"), l = r("s7"); return Math.abs(a.left - b.left) < 2 && Math.abs(b.left - d.left) < 2 && b.top - a.top > 20 && d.top - b.top > 20 && p.right <= a.left + 1 && l.left >= a.right - 1; })()`));
  await captura("lienzo-paralelo-horizontal.png");
  {
    const send = (e: string) => ev(`window.postMessage({ type: "event", event: ${e} }, "*")`);
    await send(`{ type: "run:start", botId: "lia", templateId: "paralelo-video", total: 9, trigger: "manual" }`);
    await send(`{ type: "run:step", botId: "lia", index: 2, total: 9, step: { id: "s2", kind: "logic", title: "En paralelo" }, status: "start" }`);
    await send(`{ type: "run:step", botId: "lia", index: 3, total: 9, step: { id: "s4", kind: "notify", title: "Montar las escenas" }, status: "start", rama: "Imágenes" }`);
    await send(`{ type: "run:step", botId: "lia", index: 5, total: 9, step: { id: "s5", kind: "notify", title: "Elegir la música" }, status: "start", rama: "Música" }`);
    await send(`{ type: "run:step", botId: "lia", index: 6, total: 9, step: { id: "s6", kind: "notify", title: "Crear los subtítulos" }, status: "start", rama: "Subtítulos" }`); await sleep(300);
    eq("tres ramas corriendo a la vez: las tres tarjetas y sus tres carriles se ven activos", [await ev("[...document.querySelectorAll('#editor .ed-node.live')].map(n => n.dataset.id).sort()"), await ev("document.querySelectorAll('#editor .ed-lane.live').length")], [["s2", "s4", "s5", "s6"], 3]);
    await ev(`(() => { const s = document.querySelector('#editor select[data-ft=lzdir]'); s.value = "v"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(150);
    await ev("document.querySelector('#editor [data-act=lz-tidy]').click()"); await sleep(300);
    await captura("lienzo-paralelo-ejecutando.png");
    await send(`{ type: "run:end", botId: "lia", ok: true }`); await sleep(250);
  }
  await closeEditor();
}
