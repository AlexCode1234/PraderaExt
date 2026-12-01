// Muestra del estilo «limpio» (sin IA: el código de cada escena es examples/kit-animacion/limpio-*.js): 3 escenas (~10 s), una metáfora por escena
// («tu documento entra a la caja, la lupa busca, sale la respuesta»), 2 monitos de cartulina, contador, cartel de capítulo y subtítulos en tarjetas.
// Deja el MP4, su hoja de contacto (con las reglas medidas) y una imagen lado a lado con 3 capturas del reel de referencia.
//   node scripts/muestra-estilo-limpio.mjs [--solo-lado] [--out=C:/Users/<yo>/Pradera/laboratorio/estilo-limpio] [--ref=C:/Users/<yo>/Pradera/laboratorio/reel-estilo-limpio] [--ancho=1080]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=").slice(1).join("=") || d;
const lab = path.join(os.homedir(), "Pradera", "laboratorio");
const dirOut = path.resolve(arg("out", path.join(lab, "estilo-limpio"))), dirRef = path.resolve(arg("ref", path.join(lab, "reel-estilo-limpio"))), ancho = Number(arg("ancho", "1080"));
const bundle = path.join(root, "test/.out/muestra-limpio.cjs");
fs.mkdirSync(path.dirname(bundle), { recursive: true });
fs.writeFileSync(path.join(root, "test/.out/muestra-limpio-entrada.ts"), `export * from "../../src/runner/video"; export * from "../../src/runner/guion"; export { hojaDeContacto } from "../../src/runner/hoja"; export { findBrowser } from "../../src/runner/video";`);
await build({ entryPoints: [path.join(root, "test/.out/muestra-limpio-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle);

/** El guion de la muestra (lo usa también test/estilo-limpio.ts). */
export function guionMuestra(codigo = n => fs.readFileSync(path.join(root, "examples", "kit-animacion", `limpio-${n}.js`), "utf8")) {
  const esc = (n, idea, voz, golpes) => ({ formato: "simulacion", dur: 3.4, planos: false, transicion: { tipo: "corte" }, voz, datos: { idea, codigo: codigo(n), estilo: "2d", semilla: 7 }, golpes: golpes.map(([de, a, que]) => ({ de, a, que })) });
  return {
    version: 1, titulo: "Estilo limpio · cómo responde un asistente", aspecto: "9:16", red: "generico", estilo: "limpio", fps: 30, direccion: { ritmo: "rapido" },
    escenas: [
      esc("1-entra", "Tu documento entra a la caja: cae, la caja se lo traga y el contador de páginas sube.", "Tu *documento* entra a la caja.", [[0, 1.3, "la caja entra y el documento cae"], [1.3, 3.4, "impacto: la caja lo traga y cuenta las páginas"]]),
      esc("2-busca", "La lupa recorre las fichas del documento y en dominó se encienden las que sirven.", "La lupa *busca* lo importante.", [[0, 1.15, "las fichas caen en dominó"], [1.15, 3.4, "la lupa barre y encuentra"]]),
      esc("3-sale", "La caja salta como resorte y sale la respuesta con confeti; los monitos celebran.", "Y sale la *respuesta*, clarita.", [[0, 1.1, "anticipación: la caja se agacha"], [1.1, 3.4, "sale la respuesta"]]),
    ],
    subtitulos: { modo: "frase" }, audio: { sfx: "auto" },
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  fs.mkdirSync(dirOut, { recursive: true });
  const v = M.validarGuion(guionMuestra(), M.catalogo());
  if (!v.ok) { console.error("guion no válido:", v.errores.join(" ")); process.exit(1); }
  const out = path.join(dirOut, "estilo-limpio.mp4"), t0 = Date.now();
  if (!process.argv.includes("--solo-lado")) {       // --solo-lado: rehace solo la imagen de comparación con el MP4 que ya está
    const r = await M.renderVideoDetailed({ scene: "guion", params: { guion: v.guion }, out, width: ancho, onProgress: (f, n) => { if (f % 60 === 0 || f === n) console.log(`  cuadro ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(1)} s`); } });
    console.log(JSON.stringify({ path: r.path, size: `${r.width}x${r.height}`, seconds: r.seconds, frames: r.frames, bytes: r.bytes }));
    const hj = await M.hojaDeContacto(v.guion, { archivo: out.replace(/\.mp4$/i, "-hoja.jpg"), bytes: r.bytes });
    console.log(hj.metricas.resumen); console.log("hoja:", hj.hoja);
    fs.writeFileSync(path.join(dirOut, "metricas.json"), JSON.stringify(hj.metricas, null, 2));
    fs.writeFileSync(path.join(dirOut, "guion.json"), JSON.stringify(v.guion, null, 2));
  }
  // lado a lado: fila de arriba 3 capturas del reel (referencia), fila de abajo 3 cuadros de la muestra (mismo momento del ritmo: entra · acción · resultado)
  const refs = ["t01.0s_escena1-alfombra.png", "t04.5s_vitrina-3de3.png", "t22.0s_resorte-caja.png"].map(f => path.join(dirRef, f)).filter(f => fs.existsSync(f));
  const tiempos = [2.0, 4.9, 8.3];
  const puppeteer = req("puppeteer-core"), exe = M.findBrowser();
  const b = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--allow-file-access-from-files"] });
  try {
    const page = await b.newPage(), W = 360, H = 640;
    const html = path.join(dirOut, "_lado.html"), img = f => pathToFileURL(f).href;
    fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#1b1410;font:600 22px Segoe UI,sans-serif;color:#f3e9d4">
<div style="padding:14px 18px">Arriba: reel de referencia (capturas; solo técnica y ritmo). Abajo: Pradera estilo «limpio» con monitos de cartulina propios.</div>
<div id="r" style="display:flex;gap:12px;padding:0 18px 12px">${refs.map(f => `<img src="${img(f)}" style="width:${W}px;height:${H}px;object-fit:cover;border-radius:10px">`).join("")}</div>
<div id="m" style="display:flex;gap:12px;padding:0 18px 18px">${tiempos.map(() => `<canvas width="${W}" height="${H}" style="border-radius:10px"></canvas>`).join("")}</div>
<video id="v" muted preload="auto" playsinline src="${img(out)}" style="position:absolute;left:-2000px;top:0;width:360px"></video></body>`);
    await page.setViewport({ width: 18 * 2 + W * 3 + 24, height: 70 + H * 2 + 40 });
    await page.goto(pathToFileURL(html).href, { waitUntil: "load" });
    await page.evaluate(async (ts) => {
      const v = document.getElementById("v"); await new Promise(r => v.readyState >= 1 ? r() : v.addEventListener("loadedmetadata", r, { once: true }));
      const cs = document.querySelectorAll("#m canvas");
      for (let i = 0; i < ts.length; i++) {
        await new Promise(r => { v.addEventListener("seeked", r, { once: true }); v.currentTime = ts[i]; });       // el oyente va ANTES de mover el tiempo
        await Promise.race([new Promise(r => v.requestVideoFrameCallback && v.requestVideoFrameCallback(() => r())), new Promise(r => setTimeout(r, 400))]);
        cs[i].getContext("2d").drawImage(v, 0, 0, cs[i].width, cs[i].height);
      }
    }, tiempos);
    const lado = path.join(dirOut, "lado-a-lado-reel-vs-limpio.png");
    await page.screenshot({ path: lado, fullPage: true });
    console.log("lado a lado:", lado);
  } finally { await b.close(); }
}
