// La ficha corresponde al bot clicado (por id), la escena crea la figura de CADA personaje, y la barra y la lista cuentan lo mismo. Navegador real (Edge/Chrome) sobre test/preview.html.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import assert from "node:assert/strict";
import { fileURLToPath } from "node:url"; import { createRequire } from "node:module"; import { execFileSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(path.join(root, "package.json"));
const exe = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(f => fs.existsSync(f));
if (!exe) { console.log("omitida: no hay Chrome ni Edge"); process.exit(0); }
execFileSync(process.execPath, [path.join(root, "esbuild.config.mjs")], { cwd: root, stdio: "ignore" });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end("no existe"); } r.writeHead(200, { "content-type": MIME[path.extname(f)] ?? "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const port = srv.address().port;
const puppeteer = require("puppeteer-core");
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const mk = (id, name, kind, extra = {}) => ({ schema: "pradera.bot/1", id, name, kind, model: { file: kind + ".glb", anims: [] }, engine: "claude", vars: {}, position: [(id.charCodeAt(1) % 5) - 2, 1], pradera: "p1", ...extra });
const base = { templates: [], modelBase: "../media/models", running: [], lastRuns: {}, connections: [], secrets: {}, praderas: [{ id: "p1", name: "Pradera 1", orden: 0 }], praderaActiva: "p1" };
let fallos = 0; const ok = (n, c, x = "") => { console.log((c ? "  ok  " : "  FALLA ") + n + (c ? "" : " " + x)); if (!c) fallos++; };
async function pagina(abortar) {
  const p = await browser.newPage(); await p.setViewport({ width: 1280, height: 800 });
  if (abortar) { await p.setRequestInterception(true); p.on("request", rq => (abortar(rq.url()) ? rq.abort() : rq.continue())); }
  await p.goto(`http://127.0.0.1:${port}/test/preview.html`); await wait(4500);
  const send = m => p.evaluate(m => window.postMessage(m, "*"), m);
  const datos = () => p.evaluate(() => ({ barra: document.querySelector(".pb-count")?.textContent ?? "", cab: document.querySelector("#roster .rhead span")?.textContent ?? "", chips: [...document.querySelectorAll(".chip")].length }));
  return { p, send, datos };
}
const KINDS = ["samoyedo", "gata", "robot", "zorro", "mapache"];
{ // 1) cada .glb crea su actor
  const { p, send, datos } = await pagina();
  await send({ type: "state", ...base, bots: KINDS.map((k, i) => mk("k" + i, "B" + k, k)) }); await wait(4000);
  const d = await datos();
  ok("cada personaje (.glb) crea su actor: " + KINDS.join(","), d.chips === KINDS.length && !/sin figura/.test(d.cab), JSON.stringify(d));
  ok("la barra y la lista cuentan lo mismo", d.barra.startsWith(String(KINDS.length)) && d.cab.startsWith(String(KINDS.length)), JSON.stringify(d));
  await p.close();
}
{ // 2) bot con objetivo sin plantilla + varios bots: la ficha es la del bot clicado, por id
  const { p, send, datos } = await pagina();
  const goal = { text: "Analizar nodos de Neptune en solo lectura", modo: "herramientas", maxVueltas: 10, estado: "trabajando", vueltas: [], startedAt: new Date().toISOString() };
  const bots = [mk("c3", "AWSNeptune", "robot", { goal }), mk("d1", "Lia", "samoyedo"), mk("d2", "Homura", "gata"), mk("d3", "Nieve", "samoyedo"), mk("d4", "Mochi", "samoyedo"), mk("d5", "Madoka", "gata"), mk("d6", "Tuerca", "robot")];
  await send({ type: "state", ...base, bots }); await wait(4000);
  const d = await datos(); ok("7 bots: barra, lista y etiquetas dicen 7", d.barra.startsWith("7") && d.cab.startsWith("7 "), JSON.stringify(d));
  const vistos = new Set(); let mal = "";
  for (let y = 200; y <= 700; y += 35) for (let x = 250; x <= 1000; x += 40) {
    await p.mouse.click(x, y); await wait(40);
    const f = await p.evaluate(() => { const n = document.querySelector("#pName"), pn = document.querySelector("#panel"), run = document.querySelector("#pRun"); return n && !pn?.hidden ? { nombre: n.value, id: (run?.dataset.op ?? "").split(":")[2], sub: document.querySelector("#panel .sub")?.textContent ?? "", obj: document.querySelector("#panel .goal-line")?.textContent ?? "" } : null; });
    if (!f) continue; vistos.add(f.nombre);
    const esperado = bots.find(b => b.id === f.id);
    if (!esperado || esperado.name !== f.nombre) mal += ` ${f.id}≠${f.nombre}`;
    if (f.nombre === "AWSNeptune") { ok("ficha del bot con objetivo: nombre, objetivo y estado", /Objetivo: Analizar nodos/.test(f.obj) && /trabajando en su objetivo/.test(f.sub), JSON.stringify(f)); }
    await p.keyboard.press("Escape"); await wait(40);
  }
  ok("la ficha siempre es la del bot clicado (id de la ficha = id del bot con ese nombre)", !mal && vistos.size >= 2, mal + " vistos=" + [...vistos]);
  await p.close();
}
{ // 3) un modelo que falla UNA vez no deja a ese personaje fuera para siempre, y mientras tanto la lista lo dice
  let fallar = true; const { p, send, datos } = await pagina(u => fallar && /samoyedo\.glb/.test(u));
  await send({ type: "state", ...base, bots: [mk("e1", "Lia", "samoyedo"), mk("e2", "Homura", "gata")] }); await wait(3500);
  let d = await datos(); ok("modelo caído: la lista dice «sin figura» y el resto sí aparece", /1 sin figura/.test(d.cab) && d.chips === 1, JSON.stringify(d));
  fallar = false; await send({ type: "state", ...base, bots: [mk("e1", "Lia", "samoyedo"), mk("e2", "Homura", "gata")] }); await wait(3500);
  d = await datos(); ok("reintento: el personaje aparece sin recargar", d.chips === 2 && !/sin figura/.test(d.cab), JSON.stringify(d));
  await p.close();
}
await browser.close(); srv.close();
process.exitCode = fallos ? 1 : 0;
