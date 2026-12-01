/**
 * Compila todo lo que necesitan las pruebas, UNA vez y solo si cambió algo:
 *  1. la extensión y el webview (esbuild.config.mjs → dist/),
 *  2. test/preview.html, GENERADO de test/preview.plantilla.html + el marcado real del panel (src/panelMarkup.ts),
 *  3. el harness (test/harness.ts → test/.out/harness.cjs).
 * Uso: `node test/compilar.mjs [--forzar]`. También se importa: `import { compilar } from "./compilar.mjs"`.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const J = (...p) => path.join(RAIZ, ...p);

/** Fecha de modificación más reciente de los archivos fuente bajo `dirs` (ignora .out, node_modules y dist). */
function masReciente(dirs, exts) {
  let max = 0;
  const rec = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === ".out" || e.name === "node_modules" || e.name === "dist") continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) rec(p);
      else if (exts.some(x => e.name.endsWith(x))) max = Math.max(max, fs.statSync(p).mtimeMs);
    }
  };
  for (const d of dirs) if (fs.existsSync(d)) rec(d);
  return max;
}
const mtime = f => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0);

/** El HTML de la página de pruebas: la plantilla con el cuerpo del panel real insertado. */
export async function generarPreview() {
  const r = await esbuild.build({ entryPoints: [J("src/panelMarkup.ts")], bundle: true, platform: "node", format: "cjs", write: false, logLevel: "silent" });
  const m = { exports: {} };
  vm.runInNewContext(r.outputFiles[0].text, { module: m, exports: m.exports });
  const plantilla = fs.readFileSync(J("test/preview.plantilla.html"), "utf8");
  if (!plantilla.includes("<!--CUERPO_PANEL-->")) throw new Error("test/preview.plantilla.html no tiene el marcador <!--CUERPO_PANEL-->");
  const html = plantilla.replace("<!--CUERPO_PANEL-->", m.exports.cuerpoPanel({ version: "prueba" }));
  const destino = J("test/preview.html");
  if (!fs.existsSync(destino) || fs.readFileSync(destino, "utf8") !== html) fs.writeFileSync(destino, html);
  return html;
}

export async function compilar({ forzar = false, silencio = false } = {}) {
  const log = silencio ? () => {} : m => console.log(m);
  const t0 = Date.now();
  process.chdir(RAIZ); process.env.PRADERA_BUILD_QUIET ??= "1";
  const fuentes = masReciente([J("src"), J("webview"), J("scripts")], [".ts", ".js", ".mjs", ".cjs", ".json"]);
  const extOut = mtime(J("dist/extension.js")), webOut = mtime(J("dist/webview.js"));
  const config = mtime(J("esbuild.config.mjs"));
  if (forzar || !extOut || !webOut || Math.min(extOut, webOut) < Math.max(fuentes, config)) {
    log("compilando la extensión y el webview…");
    const prev = console.log; if (silencio) console.log = () => {};
    try { await import(`${pathToFileURL(path.join(RAIZ, "esbuild.config.mjs")).href}?t=${Date.now()}`); } finally { console.log = prev; }
  } else log("extensión y webview al día");
  await generarPreview();
  const out = J("test/.out/harness.cjs");
  const fuentesTest = Math.max(fuentes, masReciente([J("test")], [".ts", ".mjs"]), mtime(J("test/preview.plantilla.html")));
  if (forzar || mtime(out) < fuentesTest) {
    log("compilando el harness…");
    fs.mkdirSync(J("test/.out"), { recursive: true });
    await esbuild.build({ entryPoints: [J("test/harness.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: J("test/vscode-stub.ts") }, outfile: out, logLevel: "error" });
  } else log("harness al día");
  log(`compilación lista en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

const real = f => { try { return fs.realpathSync(f); } catch { return path.resolve(f); } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  compilar({ forzar: process.argv.includes("--forzar") }).catch(e => { console.error(e); process.exit(1); });
}
