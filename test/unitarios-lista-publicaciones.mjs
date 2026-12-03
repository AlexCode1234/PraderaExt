// 0.37.11: lista de Publicaciones. Orden estable tras aprobar, «abierta» ≠ «marcada», «N elegidas» solo por casillas. Webview real en Chrome/Edge sin cabeza.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import { fileURLToPath } from "node:url"; import { build } from "esbuild"; import puppeteer from "puppeteer-core"; import assert from "node:assert/strict";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), tmp = path.join(root, "test", ".out", "lista-publicaciones"); fs.mkdirSync(tmp, { recursive: true });
await build({ entryPoints: [path.join(root, "test/vista-lista.ts")], bundle: true, format: "iife", platform: "browser", target: "es2022", outfile: path.join(tmp, "vista.js"), logLevel: "warning" });
fs.writeFileSync(path.join(tmp, "vista.html"), `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/media/webview.css"></head><body><section id="publicaciones" class="ui card" hidden></section><script src="./vista.js"></script></body></html>`);
const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"), p = u.pathname.startsWith("/tmp/") ? path.join(tmp, u.pathname.slice(5)) : path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": p.endsWith(".html") ? "text/html" : p.endsWith(".css") ? "text/css" : "text/javascript" }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}`;
const exe = [process.env.PRADERA_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run"] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const abrir = async () => { const pg = await browser.newPage(); await pg.setViewport({ width: 1320, height: 830 }); await pg.goto(`${base}/tmp/vista.html`); await pg.waitForFunction("window.__listo===true", { timeout: 20000 }); return pg; };
const orden = pg => pg.evaluate(() => [...document.querySelectorAll("#pubLista [data-pub-select]")].map(b => b.dataset.pubSelect));
const lista = (pg, ids) => pg.evaluate(ids => { const est = { A: "por-aprobar", B: "por-aprobar", C: "por-aprobar" }; window.__ui.actualizar(ids.map(([id, c, m]) => window.__mk(id, c, m)), [], { filas: [], archivadas: [] }, undefined); }, ids);
let fallos = 0; const t = async (n, f) => { try { await f(); console.log("ok   ", n); } catch (e) { fallos++; console.log("FALLA", n, "-", e.message.split("\n")[0]); } };
try {
  const antes = [["A", "por-aprobar", 10], ["B", "por-aprobar", 20], ["C", "por-aprobar", 30]], despues = [["A", "aprobada", 10], ["B", "por-aprobar", 20], ["C", "por-aprobar", 30]];   // la más nueva va arriba: al aprobar A baja a «en cola»
  const natural = async () => { const pg = await abrir(); await lista(pg, despues); await pg.click("#pubTab-todas"); await wait(80); const o = await orden(pg); await pg.close(); return o; };
  await t("orden estable: la pieza aprobada (pasa a «en cola») se queda en su lugar y seleccionada", async () => {
    const nat = await natural(); assert.notDeepEqual(nat, ["cupo:A", "cupo:B", "cupo:C"], "el banco debe provocar el salto (si no, la prueba no mide nada)");
    const pg = await abrir(); await lista(pg, antes); await pg.click("#pubTab-todas"); await wait(80);
    const o1 = await orden(pg); await pg.click(`[data-pub-select="cupo:A"]`); await wait(60);
    await lista(pg, despues); await wait(100);
    assert.deepEqual(await orden(pg), o1, "la lista se reordenó tras aprobar");
    assert.equal(await pg.evaluate(() => document.querySelector("#pubLista .pub-row.selected")?.dataset.pubSelect), "cupo:A");
    await pg.click("#pubRefresh"); await lista(pg, despues); await wait(100);
    assert.deepEqual(await orden(pg), nat, "al recargar vuelve el orden natural"); await pg.close();
  });
  await t("«abierta» y «marcada» se ven distintas: la abierta no tiene casilla marcada, la marcada trae casilla visible y cuenta «N elegidas»", async () => {
    const pg = await abrir(); await lista(pg, antes); await pg.click("#pubTab-todas"); await wait(80);
    const s = await pg.evaluate(() => { const ab = document.querySelector("#pubLista .pub-row.selected"), fila = ab?.closest(".pb-fila"); return { abierta: !!ab, marcada: fila?.classList.contains("marcada"), casilla: !!fila?.querySelector("input[type=checkbox]"), elegidas: /elegidas/.test(document.querySelector("#pubListaCab")?.textContent ?? "") }; });
    assert.deepEqual(s, { abierta: true, marcada: false, casilla: true, elegidas: false }, "la pieza abierta no cuenta como elegida");
    await pg.click(`[data-pub-marca="cupo:B"]`); await wait(80);
    const m = await pg.evaluate(() => { const css = e => getComputedStyle(e); const ab = document.querySelector("#pubLista .pub-row.selected"), mk = document.querySelector("#pubLista .pb-fila.marcada .pub-row"); return { n: document.querySelector("#pubListaCab")?.textContent.match(/(\d+) elegidas/)?.[1], bordeAbierta: css(ab).borderLeftWidth + css(ab).borderLeftColor, bordeMarcada: css(mk).borderLeftWidth + css(mk).borderLeftColor, sombraAbierta: css(ab).boxShadow, sombraMarcada: css(mk).boxShadow, etiquetaAbierta: !!ab.closest(".pb-fila").querySelector(".pb-abierta"), etiquetaMarcada: !!mk.closest(".pb-fila").querySelector(".pb-abierta") }; });
    assert.equal(m.n, "1"); assert.equal(m.etiquetaAbierta, true, "la abierta lleva su marca «Abierta»"); assert.equal(m.etiquetaMarcada, false);
    assert.notEqual(m.bordeAbierta + m.sombraAbierta, m.bordeMarcada + m.sombraMarcada, "abierta y marcada se ven igual"); await pg.close();
  });
} finally { await browser.close(); srv.close(); }
process.exitCode = fallos ? 1 : 0; console.log(fallos ? `${fallos} fallan` : "todo ok");
