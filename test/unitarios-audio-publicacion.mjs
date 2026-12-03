// 0.37.11: al abrir una pieza con video (bandeja, cola de cupos, varios medios) se PIDE la pista de escucha y se dibuja el reproductor sincronizado.
// Corre la webview real en Chrome/Edge sin cabeza. Uso: node test/unitarios-audio-publicacion.mjs
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import { fileURLToPath } from "node:url"; import { build } from "esbuild"; import puppeteer from "puppeteer-core"; import assert from "node:assert/strict";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), tmp = path.join(root, "test", ".out", "audio-publicacion"); fs.mkdirSync(tmp, { recursive: true });
await build({ entryPoints: [path.join(root, "test/vista-audio.ts")], bundle: true, format: "iife", platform: "browser", target: "es2022", outfile: path.join(tmp, "vista.js"), logLevel: "warning" });
fs.writeFileSync(path.join(tmp, "vista.html"), `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/media/webview.css"></head><body><section id="publicaciones" class="ui card" hidden></section><script src="./vista.js"></script></body></html>`);
const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"), p = u.pathname.startsWith("/tmp/") ? path.join(tmp, u.pathname.slice(5)) : path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": p.endsWith(".html") ? "text/html" : p.endsWith(".css") ? "text/css" : "text/javascript" }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}`;
const exe = [process.env.PRADERA_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean).find(p => fs.existsSync(p));
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run"] });
const abrir = async caso => { const pg = await browser.newPage(); await pg.setViewport({ width: 1320, height: 830 }); await pg.goto(`${base}/tmp/vista.html?caso=${caso}`); await pg.waitForFunction("window.__listo===true", { timeout: 20000 }); return pg; };
let fallos = 0;
const t = async (nombre, f) => { try { await f(); console.log("ok   ", nombre); } catch (e) { fallos++; console.log("FALLA", nombre, "-", e.message.split("\n")[0]); } };
try {
  for (const [caso, id] of [["bandeja", "p1"], ["cupo", "cupo:c1"]]) await t(`${caso}: pide la pista y dibuja el reproductor sincronizado`, async () => {
    const pg = await abrir(caso);
    const ll = await pg.evaluate(() => window.__llamadas.filter(x => x[0] === "audio"));
    assert.deepEqual(ll, [["audio", id, 0]], "no se pidió la pista de escucha de la pieza abierta");
    assert.equal(await pg.evaluate(() => document.querySelectorAll("#pubFicha .pub-audio audio[data-pub-audio='0']").length), 1, "falta el reproductor de la pista");
    await pg.evaluate(id => window.__ui.audio(id, 0, { src: "/media/audio/analisis.html" }), id);
    const r = await pg.evaluate(() => { const a = document.querySelector("[data-pub-audio='0']"), v = document.querySelector("[data-pub-video='0']"); return { oculto: a.hidden, src: a.getAttribute("src"), mudo: v.muted, sync: v.classList.contains("pub-synced"), estado: document.querySelector("[data-audio-status='0']").textContent }; });
    assert.equal(r.oculto, false); assert.ok(r.src); assert.equal(r.mudo, true, "el video debe ir mudo y sonar por la pista"); assert.equal(r.sync, true); assert.match(r.estado, /se reproduce junto con la imagen/);
    await pg.close();
  });
  await t("varios medios: cada video pide su pista y la visible es la de su medio", async () => {
    const pg = await abrir("dos");
    const ll = await pg.evaluate(() => window.__llamadas.filter(x => x[0] === "audio").map(x => x[2]).sort());
    assert.deepEqual(ll, [0, 1], "no se pidió la pista de cada video");
    await pg.evaluate(() => { window.__ui.audio("p1", 0, { src: "/a0.wav" }); window.__ui.audio("p1", 1, { src: "/a1.wav" }); });
    await pg.click("[data-pub-medio-nav='1']");
    const r = await pg.evaluate(() => [...document.querySelectorAll("figure[data-pub-medio]")].map(f => ({ visible: !f.hidden, audio: f.querySelector("audio")?.getAttribute("src") })));
    assert.deepEqual(r, [{ visible: false, audio: "/a0.wav" }, { visible: true, audio: "/a1.wav" }]);
    await pg.close();
  });
} finally { await browser.close(); srv.close(); }
process.exitCode = fallos ? 1 : 0; console.log(fallos ? `${fallos} fallan` : "todo ok");
