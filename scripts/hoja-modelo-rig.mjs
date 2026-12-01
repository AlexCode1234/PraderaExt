// Hoja de modelo (model sheet) del rig 2D «pradera.rig2d/2», dibujada con el MISMO kit que usa la caja: por personaje, vuelta (frente, 3/4, perfil)
// con líneas guía de proporción, 6 expresiones (cabeza grande) y poses clave (contacto y paso del caminar, carrera, agache y aire del salto,
// saludo, apuntar, sentado, celebrar). Más una hoja con los 7 diseños juntos. Es la referencia con la que el ojo del animador compara.
//   node scripts/hoja-modelo-rig.mjs [--out=C:/Users/<yo>/Pradera/laboratorio/rig2d-v2] [--solo=monito-a]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const dirOut = path.resolve(arg("out", path.join(os.homedir(), "Pradera", "laboratorio", "rig2d-v2"))), solo = arg("solo", "");
const bundle = path.join(root, "test/.out/hoja-modelo.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/hoja-modelo-entrada.ts"), `export { findBrowser, launchBrowser, closeBrowser } from "../../src/runner/video";`);
await build({ entryPoints: [path.join(root, "test/.out/hoja-modelo-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const V = req(bundle), K = req(path.join(root, "media", "video", "pradera-kit.js"));
const kit = fs.readFileSync(path.join(root, "media", "video", "pradera-kit.js"), "utf8");
const exe = V.findBrowser(); if (!exe) throw new Error("Hace falta Chrome o Edge");
const live = {}, b = await V.launchBrowser(exe, live, () => false, undefined, "dibujar la hoja de modelo");
fs.mkdirSync(dirOut, { recursive: true });

// --- lo que corre en la página: dibuja una hoja en un canvas y devuelve el PNG
function hoja(id, modo) {
  const PK = self.PraderaKit, W = 2400, H = modo === "todos" ? 1100 : 1720, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); PK.cuadro(g, 0.35, W, H, {});
  g.fillStyle = "#fbf6ea"; g.fillRect(0, 0, W, H);
  const tit = (txt, x, y, size, col) => { g.save(); g.font = `800 ${size}px 'Segoe UI', Arial, sans-serif`; g.fillStyle = col || "#2a1d18"; g.fillText(txt, x, y); g.restore(); };
  const guia = (y, x0, x1, txt) => { g.save(); g.strokeStyle = "rgba(76,111,181,0.45)"; g.setLineDash([10, 8]); g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.setLineDash([]); g.font = "600 20px 'Segoe UI', Arial"; g.fillStyle = "rgba(76,111,181,0.9)"; g.fillText(txt, x1 + 8, y + 6); g.restore(); };
  const caja = (x, y, w, h, txt) => { g.save(); g.strokeStyle = "rgba(42,29,24,0.18)"; g.lineWidth = 2; g.strokeRect(x, y, w, h); g.font = "600 22px 'Segoe UI', Arial"; g.fillStyle = "#6b5b52"; g.fillText(txt, x + 12, y + h - 14); g.restore(); };
  const sinParpadeo = m => m.parpadeo(false);
  const banco = (x, y, alto) => { g.save(); g.fillStyle = "#c08048"; g.strokeStyle = "#2a1d18"; g.lineWidth = 4; g.beginPath(); g.roundRect(x - 70, y - alto - 14, 110, 18, 8); g.fill(); g.stroke(); g.fillRect(x - 60, y - alto, 10, alto); g.strokeRect(x - 60, y - alto, 10, alto); g.fillRect(x + 20, y - alto, 10, alto); g.strokeRect(x + 20, y - alto, 10, alto); g.restore(); };
  if (modo === "todos") {
    const ids = Object.keys(PK.PERSONAJES); tit("Pradera · rig 2D v2 · los " + ids.length + " diseños (7 base + reparto de la tienda de ejemplo, mismo kit que la caja)", 40, 64, 40);
    const paso = (W - 80) / ids.length;
    ids.forEach((pid, i) => {
      const x = 40 + paso * (i + 0.5), suelo = 960; PK.cuadro(g, 0.35, W, H, {});
      sinParpadeo(PK.personaje(pid).en(x, suelo).tam(620).mira(1)).accion("quieto", 0.35).dibujar();
      tit(PK.PERSONAJES[pid].nombre, x - 50, 1040, 34); tit(pid + " · " + PK.PERSONAJES[pid].cuerpo, x - 90, 1075, 20, "#6b5b52");
    });
    return c.toDataURL("image/png");
  }
  const D = PK.PERSONAJES[id], nombre = D.nombre;
  tit(`${nombre} (${id}) · hoja de modelo · rig pradera.rig2d/2`, 40, 60, 40);
  tit(`cuerpo «${D.cuerpo}» · cabeza ${D.cabeza} u · torso ${D.torso} u · piernas ${D.pierna[0] + D.pierna[1]} u · mano «${D.tipoMano}» · pie «${D.tipoPie}»`, 40, 98, 22, "#6b5b52");
  // fila 1: vuelta + guías de proporción
  const tam = 560, suelo1 = 700, vistas = [["frente", 260], ["3/4", 640], ["perfil", 1020], ["3/4 ← izquierda", 1400]];
  let medidas = null;
  vistas.forEach(([v, x], i) => {
    PK.cuadro(g, 0.35, W, H, {});
    const m = sinParpadeo(PK.personaje(id).en(x, suelo1).tam(tam).mira(i === 3 ? -1 : 1).vista(i === 3 ? "3/4" : v));
    const r = m.accion("quieto", 0.35).dibujar(); if (!medidas) medidas = r;
    tit(v, x - 40, suelo1 + 60, 26, "#6b5b52");
  });
  guia(suelo1, 80, 1560, "suelo"); guia(medidas.caja.y, 80, 1560, "alto"); guia(medidas.cabeza[1], 80, 1560, "centro cabeza");
  // poses clave (columna derecha arriba)
  const poses = [["caminar · contacto", m => m.accion("caminar", 0, { fase: 0 })], ["caminar · paso", m => m.accion("caminar", 0, { fase: 0.3 })], ["correr", m => m.accion("correr", 0, { fase: 0.15 })],
    ["saltar · agache", m => m.accion("saltar", 0.42)], ["saltar · aire", m => m.accion("saltar", 0.8)], ["saludar", m => m.accion("saludar", 0.9)], ["apuntar", m => m.accion("apuntar", 1.2, { a: [m.x + 400, m.y - 400] })], ["sentado", m => { banco(m.x - 8, m.y, m.s * (m.D.pierna[0] + m.D.pierna[1]) * 0.5); return m.accion("sentarse", 2); }], ["celebrar", m => m.accion("celebrar", 0.35)]];
  const px0 = 1620, pw = 260, ph = 330;
  poses.forEach(([txt, fn], i) => {
    const col = i % 3, fila = Math.floor(i / 3), x = px0 + col * pw, y = 120 + fila * (ph + 10);
    caja(x, y, pw - 10, ph, txt); PK.cuadro(g, 0.35, W, H, {}); g.save(); g.beginPath(); g.rect(x, y, pw - 10, ph); g.clip();
    fn(sinParpadeo(PK.personaje(id).en(x + pw / 2 - 5, y + ph - 50).tam(250).mira(1))).dibujar(); g.restore();
  });
  // fila 2: 6 expresiones (cabeza grande, 3/4)
  const ex = ["neutral", "feliz", "sorpresa", "triste", "enojo", "pensativo"], ew = 2320 / 6;
  ex.forEach((e, i) => {
    const x = 40 + i * ew, y = 1150, h2 = 520; caja(x, y, ew - 12, h2, e); PK.cuadro(g, 0.35, W, H, {});
    g.save(); g.beginPath(); g.rect(x, y, ew - 12, h2 - 40); g.clip();   // la cabeza centrada en la caja
    const m2 = sinParpadeo(PK.personaje(id).tam(11000 / D.cabeza).mira(1)); m2.en(0, 0).accion("quieto", 0.35).expresion(e); const est = m2._esq(m2.P), cab = m2.aMundo(est.cabeza);
    m2.en(x + (ew - 12) / 2 - cab[0], y + (h2 - 40) / 2 + 45 - cab[1]).accion("quieto", 0.35).expresion(e).dibujar(); g.restore();
  });
  return c.toDataURL("image/png");
}

const page = await b.newPage();
await page.setContent(`<!doctype html><html><body><script>${kit.replace(/<\/script/gi, "<\\/script")}</script></body></html>`);
const ids = Object.keys(K.PERSONAJES).filter(i => !solo || i === solo), salida = [];
try {
  for (const id of ids) {
    const url = await page.evaluate(hoja, id, "uno"), f = path.join(dirOut, `hoja-modelo-${id}.png`);
    fs.writeFileSync(f, Buffer.from(url.split(",")[1], "base64")); salida.push({ id, archivo: f, bytes: fs.statSync(f).size });
  }
  if (!solo) { const url = await page.evaluate(hoja, "", "todos"), f = path.join(dirOut, "hoja-modelo-todos.png"); fs.writeFileSync(f, Buffer.from(url.split(",")[1], "base64")); salida.push({ id: "todos", archivo: f, bytes: fs.statSync(f).size }); }
} finally { await V.closeBrowser(b); if (live.profile) fs.rmSync(live.profile, { recursive: true, force: true }); }
console.log(JSON.stringify(salida, null, 1));
