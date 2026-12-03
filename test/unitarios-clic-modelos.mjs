// 0.37.10 — (1) el clic abre SIEMPRE al bot apuntado (etiqueta/globo, cuerpos encimados, lista «Bots»); (2) al cambiar la conexión de un bot, el bloque del modelo se repinta YA con la lista de la conexión elegida.
// Navegador real (Chrome/Edge) sobre test/preview.html. CAPTURAS=<carpeta> CAPTURA_TAG=antes|despues guarda imágenes.
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import { fileURLToPath } from "node:url"; import { createRequire } from "node:module"; import { execFileSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(path.join(root, "package.json"));
const exe = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(f => fs.existsSync(f));
if (!exe) { console.log("omitida: no hay Chrome ni Edge"); process.exit(0); }
execFileSync(process.execPath, [path.join(root, "esbuild.config.mjs")], { cwd: root, stdio: "ignore" });
const CAP = process.env.CAPTURAS, TAG = process.env.CAPTURA_TAG ?? "despues"; if (CAP) fs.mkdirSync(CAP, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end("no existe"); } r.writeHead(200, { "content-type": MIME[path.extname(f)] ?? "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const port = srv.address().port;
const puppeteer = require("puppeteer-core");
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const mk = (id, name, kind, position, extra = {}) => ({ schema: "pradera.bot/1", id, name, kind, model: { file: kind + ".glb", anims: [] }, engine: "claude", vars: {}, position, pradera: "p1", ...extra });
const base = { templates: [], modelBase: "../media/models", running: [], lastRuns: {}, connections: [], secrets: {}, praderas: [{ id: "p1", name: "Pradera 1", orden: 0 }], praderaActiva: "p1" };
let fallos = 0; const ok = (n, c, x = "") => { console.log((c ? "  ok  " : "  FALLA ") + n + (c ? "" : " " + x)); if (!c) fallos++; };
async function pagina() {
  const p = await browser.newPage(); await p.setViewport({ width: 1280, height: 800 });
  const errores = []; p.on("pageerror", e => errores.push(String(e))); p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
  await p.goto(`http://127.0.0.1:${port}/test/preview.html`); await wait(4500);
  return { p, errores, send: m => p.evaluate(m => window.postMessage(m, "*"), m) };
}
const verModelo = p => p.evaluate(() => { const d = [...document.querySelectorAll("#panel details")].find(x => /Conexión y modelo/.test(x.querySelector("summary")?.textContent ?? "")); if (d) { d.open = true; d.scrollIntoView({ block: "center" }); } });
const foto = async (p, n) => { if (CAP) await p.screenshot({ path: path.join(CAP, `${n}-${TAG}.png`) }); };

// ---------- 1) el clic
{
  const { p, send, errores } = await pagina();
  const goal = { text: "Analizar nodos de Neptune en solo lectura", modo: "herramientas", maxVueltas: 10, estado: "trabajando", vueltas: [], startedAt: new Date().toISOString() };
  const bots = [mk("a1", "Lia", "samoyedo", [-2, 1]), mk("a2", "Homura", "gata", [2, 1]), mk("a3", "Tuerca", "robot", [0, 1]), mk("c3", "AWSNeptune", "robot", [0.3, 1.2], { goal })];
  await send({ type: "state", ...base, bots, running: ["c3"] }); await wait(4000);
  await p.evaluate(() => window.__world.simulate(25)); await wait(400);
  const abre = async (x, y, captura) => { await p.mouse.click(x, y); await wait(80); const n = await p.evaluate(() => { const n = document.querySelector("#pName"), pn = document.querySelector("#panel"); return n && !pn?.hidden ? n.value : null; }); if (captura) await foto(p, captura); await p.keyboard.press("Escape"); await wait(80); return n; };
  // utilidades en la página: pantalla de un punto del mundo, y colocar un bot (suelto y quieto) en el punto del suelo que se ve en (x,y) de pantalla, a una profundidad relativa
  await p.evaluate(() => {
    const w = window.__world;
    w.__box = a => { const r = w.canvas.getBoundingClientRect(), b = new w.camera.position.constructor(), box = new (a.root.position.constructor)(); const m = []; a.model.updateWorldMatrix(true, true); const pts = []; const mn = { x: 1e9, y: 1e9 }, mx = { x: -1e9, y: -1e9 }; a.model.traverse(o => { if (o.isMesh && !o.userData.outline) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox; for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) { const v = new w.camera.position.constructor(x, y, z).applyMatrix4(o.matrixWorld).project(w.camera); const sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height; mn.x = Math.min(mn.x, sx); mn.y = Math.min(mn.y, sy); mx.x = Math.max(mx.x, sx); mx.y = Math.max(mx.y, sy); } } }); return { x0: mn.x, y0: mn.y, x1: mx.x, y1: mx.y }; };
    w.__centro = a => { const r = w.canvas.getBoundingClientRect(), v = a.root.position.clone().setY(a.root.position.y + a.height / 2).project(w.camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
    w.__poner = (id, x, y, alt, atras = 0) => { const r = w.canvas.getBoundingClientRect(), ndc = { x: ((x - r.left) / r.width) * 2 - 1, y: -((y - r.top) / r.height) * 2 + 1 }; const v = new w.camera.position.constructor(ndc.x, ndc.y, 0.5).unproject(w.camera), d = v.sub(w.camera.position).normalize(), gy = w.actors.get(id).gy; const t = (gy + alt - w.camera.position.y) / d.y - atras; const P = w.camera.position.clone().addScaledVector(d, t); w.relocate(id, P.x, P.z); w.actors.get(id).nav.detener(); w.actors.get(id).target = null; w.actors.get(id).idleUntil = 1e9; w.actors.get(id).nextAct = 1e9; w.actors.get(id).nextExplore = 1e9; };
  });
  const chipDe = id => p.evaluate(id => { const b = window.__world.actors.get(id).chip.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, b: b.bottom, t: b.top, w: b.width }; }, id);
  const aws = await chipDe("c3");
  // a) Tuerca (bot normal) DETRÁS de la etiqueta de AWSNeptune: clic en la etiqueta → AWSNeptune
  await p.evaluate(({ x, y }) => window.__world.__poner("a3", x, y + 22, 0.8), aws);
  await wait(400);
  const aws2 = await chipDe("c3"); Object.assign(aws, aws2);        // la etiqueta se mueve con el bot: se mide justo antes de clicar
  const tue = await p.evaluate(() => { const a = window.__world.actors.get("a3"); return { c: window.__world.__centro(a), bx: window.__world.__box(a) }; });
  ok("clic en la etiqueta de AWSNeptune (con Tuerca justo detrás) abre AWSNeptune", (await abre(aws.x, aws.y, "1-clic-en-etiqueta-AWSNeptune")) === "AWSNeptune", "abrió otro");
  // b) el cuerpo de Tuerca, fuera de la etiqueta de AWSNeptune, sigue abriendo a Tuerca
  const yFuera = Math.max(aws.b + 8, tue.c.y + 10);
  ok("clic en el cuerpo de Tuerca (debajo de la etiqueta) abre Tuerca", yFuera < tue.bx.y1 - 2 && (await abre(tue.c.x, yFuera)) === "Tuerca", `y=${yFuera} etiqueta hasta ${aws.b}, cuerpo hasta ${tue.bx.y1}`);
  // c) clic en el cuerpo de AWSNeptune
  const cAws = await p.evaluate(() => window.__world.__centro(window.__world.actors.get("c3")));
  await p.evaluate(() => window.__world.relocate("a3", 30, 30)); await wait(150);
  ok("clic en el cuerpo de AWSNeptune (trabajando) abre AWSNeptune", (await abre(cAws.x, cAws.y)) === "AWSNeptune");
  // d) dos cuerpos en el mismo rayo: gana el más cercano al clic en pantalla, no el más cercano a la cámara
  //    Homura (lejos) en el punto S; Lia (delante, más cerca de la cámara) con su centro 22 px a la izquierda, pero su cuerpo también cubre S.
  await p.evaluate(() => { for (const id of ["a3"]) window.__world.relocate(id, 40, 40); for (const a of window.__world.actors.values()) { a.nav.detener(); a.target = null; a.idleUntil = 1e9; a.nextAct = 1e9; a.nextExplore = 1e9; } });
  const S = { x: 640, y: 430 };
  await p.evaluate(({ x, y }) => { window.__world.__poner("a2", x, y, 0.8); window.__world.__poner("a1", x - 22, y + 6, 0.8, 1.6); }, S);
  await wait(300);
  const dos = await p.evaluate(() => { const w = window.__world; return { lia: w.__centro(w.actors.get("a1")), hom: w.__centro(w.actors.get("a2")), liaBox: w.__box(w.actors.get("a1")), homBox: w.__box(w.actors.get("a2")) }; });
  if (process.env.DEPURA) console.log(JSON.stringify(dos));
  const sobre = (bx, pt) => pt.x > bx.x0 && pt.x < bx.x1 && pt.y > bx.y0 && pt.y < bx.y1;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const punto = { x: dos.hom.x, y: dos.hom.y };
  ok("(preparación) el punto de clic cae sobre AMBOS cuerpos y más cerca del centro de Homura", sobre(dos.liaBox, punto) && sobre(dos.homBox, punto) && dist(punto, dos.hom) < dist(punto, dos.lia), JSON.stringify(dos));
  const nHom = await abre(punto.x, punto.y, "2-clic-sobre-Homura-con-Lia-delante");
  ok("dos cuerpos en el mismo rayo: el clic sobre el centro de Homura abre Homura (aunque Lia esté más cerca de la cámara)", nHom === "Homura", `abrió ${nHom}`);
  const pl = { x: dos.lia.x - 12, y: dos.lia.y };
  const nLia = await abre(pl.x, pl.y);
  ok("dos cuerpos en el mismo rayo: el clic hacia el centro de Lia abre Lia", nLia === "Lia", `abrió ${nLia}`);
  // e) la lista «Bots» abre a cualquiera
  await p.evaluate(() => { for (const id of ["a1", "a2", "a3"]) window.__world.relocate(id, 25 + id.charCodeAt(1), 25); });
  const malos = [];
  for (const b of bots) {
    const hay = await p.$(`#roster [data-open="${b.id}"]`); if (!hay) { malos.push(b.name + " sin fila"); continue; }
    await p.click(`#roster [data-open="${b.id}"]`); await wait(150);
    const n = await p.evaluate(() => document.querySelector("#pName")?.value ?? null); if (n !== b.name) malos.push(`${b.name}→${n}`);
    await p.click("#pBack"); await wait(150);
  }
  ok("desde la lista «Bots» se abre cada bot (4 de 4), incluido el de objetivo", !malos.length, malos.join(" "));
  ok("consola limpia en la prueba del clic", !errores.length, errores.join(" | "));
  await p.close();
}

// ---------- 2) el modelo sigue a la conexión
{
  const { p, send, errores } = await pagina();
  const M = (...ids) => ids.map(id => ({ id, label: id.toUpperCase(), origin: "fabrica" }));
  const conexiones = [
    { id: "claude", name: "Claude Code", type: "cli", cli: "claude", model: "sonnet", models: M("sonnet-x", "opus-x") },
    { id: "codex", name: "Codex", type: "cli", cli: "codex", models: M("gpt-cdx-1") },
    { id: "kiro", name: "Kiro", type: "cli", cli: "kiro", models: M("kiro-auto", "kiro-sonnet"), modelsAt: new Date().toISOString() },
    { id: "gemini", name: "Sin lista", type: "cloud", provider: "openai", model: "g" },
    { id: "kiro2", name: "Kiro sin lista", type: "cli", cli: "kiro" },
  ];
  const b = mk("k1", "Bruno", "robot", [0, 1], { engine: "kiro", engineModel: "kiro-sonnet" });
  await p.evaluate(({ b, c }) => { bots = [b]; connections = c; state(); }, { b, c: conexiones }); await wait(3500);      // el anfitrión simulado devuelve «state» en cada bot:update, como el real
  await p.click('#roster [data-open="k1"]'); await wait(300);
  // el anfitrión real tarda en devolver el «state» (guarda en globalState, lee secretos…): aquí 2,5 s. El bloque del modelo no puede esperarlo.
  await p.evaluate(() => { const orig = window.postMessage.bind(window); window.postMessage = (m, o) => (m && m.type === "state" ? setTimeout(() => orig(m, o), 2500) : orig(m, o)); });
  const bloque = () => p.evaluate(() => ({ eng: document.querySelector("#pEngine")?.value, opciones: [...document.querySelectorAll("#pModel option")].map(o => o.textContent.trim()), sel: document.querySelector("#pModel")?.selectedOptions[0]?.textContent.trim() ?? null, refresh: !!document.querySelector("#pModelRefresh"), manual: !!document.querySelector("#pModelManual"), usar: !!document.querySelector("#pModelManualOk"), estado: document.querySelector("#pModelEstado")?.textContent ?? null, extra: !!document.querySelector("#pModelExtra") }));
  const cambiar = async id => { await p.select("#pEngine", id); await wait(200); const r = await bloque(); await wait(2800); return r; };      // se lee a los 200 ms (antes del «state» del anfitrión) y luego se deja asentar
  const k0 = await bloque();
  ok("Kiro (inicio): su lista, su modelo elegido y sus controles", k0.eng === "kiro" && k0.sel?.startsWith("KIRO-SONNET") && k0.opciones.length === 3 && k0.refresh && k0.manual && k0.usar && /2 modelos/.test(k0.estado ?? ""), JSON.stringify(k0));
  await verModelo(p); await foto(p, "3-modelo-kiro");
  const cx = await cambiar("codex");
  ok("Kiro → Codex: solo la lista de Codex en «El de la conexión», sin controles de Kiro", cx.eng === "codex" && cx.opciones.length === 2 && cx.opciones[0].startsWith("El de la conexión") && cx.opciones[1].startsWith("GPT-CDX-1") && cx.sel?.startsWith("El de la conexión") && !cx.refresh && !cx.manual && !cx.usar && !cx.extra && cx.estado === null, JSON.stringify(cx));
  await verModelo(p); await foto(p, "4-modelo-codex");
  const cl = await cambiar("claude");
  ok("Codex → Claude: la lista de Claude y su modelo por defecto", cl.eng === "claude" && cl.opciones.length === 3 && /^El de la conexión \(sonnet\)/.test(cl.opciones[0]) && cl.opciones[1].startsWith("SONNET-X") && !cl.refresh && !cl.estado, JSON.stringify(cl));
  const ge = await cambiar("gemini");
  ok("Claude → conexión sin lista: no queda selector ni controles de Kiro", ge.eng === "gemini" && ge.opciones.length === 0 && !ge.refresh && !ge.manual && !ge.extra && ge.estado === null, JSON.stringify(ge));
  const k1 = await cambiar("kiro");
  ok("→ Kiro de nuevo: su lista y sus extras, el modelo en «Automático»", k1.eng === "kiro" && k1.opciones.length === 3 && /^Automático/.test(k1.sel ?? "") && k1.refresh && k1.manual && /2 modelos/.test(k1.estado ?? ""), JSON.stringify(k1));
  await p.evaluate(() => { window.__msgs = []; });
  const k2 = await cambiar("kiro2");
  const pedidos = await p.evaluate(() => window.__msgs.filter(m => m.type === "conn:models").map(m => [m.id, !!m.auto]));
  ok("→ Kiro sin lista cargada: se ve «Cargando…» y se dispara su carga", k2.eng === "kiro2" && /Cargando/.test(k2.estado ?? "") && k2.refresh && pedidos.some(x => x[0] === "kiro2" && x[1]), JSON.stringify({ k2, pedidos }));
  const bot = await p.evaluate(() => window.__msgs.filter(m => m.type === "bot:update").map(m => m.bot.engine + "|" + JSON.stringify(m.bot.engineModel)));
  ok("el cambio también se guarda (bot:update con engineModel vacío)", bot.includes("kiro2|\"\""), JSON.stringify(bot));
  await verModelo(p); await foto(p, "5-modelo-kiro-sin-lista");
  ok("consola limpia en la prueba del modelo", !errores.length, errores.join(" | "));
  await p.close();
}
// ---------- 3) los avisos caducan, se cierran y no se apilan
{
  const { p, send, errores } = await pagina();
  await send({ type: "state", ...base, bots: [mk("v1", "Lia", "samoyedo", [0, 1])] }); await wait(2500);
  const cuenta = () => p.evaluate(() => ({ log: [...document.querySelectorAll("#log > div")].map(d => d.textContent.replace(/^\S+\s/, "")), op: (() => { const l = document.querySelector("#opline"); return l.hidden ? null : l.textContent; })(), x: !!document.querySelector("#opline .op-x") }));
  await send({ type: "toast", message: "Elige explícitamente una opción de privacidad devuelta por TikTok.", level: "error" });
  await send({ type: "toast", message: "Elige explícitamente una opción de privacidad devuelta por TikTok.", level: "error" });
  await send({ type: "toast", message: "Listo", level: "info" });
  await wait(150); let c = await cuenta();
  ok("el mismo aviso repetido no se apila (2 envíos del error + 1 info = 2 avisos)", c.log.length === 2, JSON.stringify(c));
  await p.keyboard.press("Escape"); await wait(100); c = await cuenta();
  ok("Escape cierra los avisos de error/advertencia a la vista", !c.log.some(t => /TikTok/.test(t)), JSON.stringify(c));
  await wait(4300); c = await cuenta();
  ok("el aviso informativo caduca a los ~4 s", c.log.length === 0, JSON.stringify(c));
  await send({ type: "toast", message: "Otro error", level: "error" }); await wait(7000); c = await cuenta();
  ok("el error sigue a los 7 s…", c.log.length === 1, JSON.stringify(c));
  await wait(1400); c = await cuenta();
  ok("…y caduca a los ~8 s", c.log.length === 0, JSON.stringify(c));
  ok("consola limpia en la prueba de avisos", !errores.length, errores.join(" | "));
  await p.close();
}
await browser.close(); srv.close();
console.log(fallos ? `${fallos} FALLAS` : "todo ok"); process.exitCode = fallos ? 1 : 0;
