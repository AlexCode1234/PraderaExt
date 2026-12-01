import * as esbuild from "esbuild";
import fs from "node:fs";
const watch = process.argv.includes("--watch");
/** `PRADERA_BUILD_QUIET=1` (lo pone test/compilar.mjs) deja pasar solo los errores. */
const LOG = process.env.PRADERA_BUILD_QUIET ? "error" : "info";

/** Host de la extensión (Node, CommonJS para VS Code/Kiro). Todo queda empaquetado: el VSIX no lleva node_modules. */
const ext = {
  entryPoints: ["src/extension.ts"],
  bundle: true, platform: "node", format: "cjs", target: "node18",
  outfile: "dist/extension.js", external: ["vscode", "pg-native", "cloudflare:sockets"], sourcemap: watch, minify: !watch, logLevel: LOG,
};
const codexProxy={entryPoints:["src/codexMcpProxyMain.ts"],bundle:true,platform:"node",format:"cjs",target:"node18",outfile:"dist/codex-mcp-proxy.js",sourcemap:watch,minify:!watch,logLevel:LOG};
/** Webview (navegador, ESM; Three.js queda empaquetado, sin CDN). */
const web = {
  entryPoints: ["webview/main.ts"],
  bundle: true, platform: "browser", format: "esm", target: "es2022",
  outfile: "dist/webview.js", sourcemap: watch, logLevel: LOG, minify: !watch,
};
/** Formulario de datos del agente (0.22.0): el chat lo carga como script suelto (window.PraderaPedir); el panel principal lo importa dentro de dist/webview.js. */
const pedir = { entryPoints: ["webview/pedirDatos.ts"], bundle: true, platform: "browser", format: "iife", target: "es2022", outfile: "dist/pedirDatos.js", sourcemap: watch, logLevel: LOG, minify: !watch };
/** Chat del agente (0.22.2): estado de carga y latido como script suelto (window.PraderaCarga, window.PraderaLatido). */
const chatLib = { entryPoints: ["webview/chatLib.ts"], bundle: true, platform: "browser", format: "iife", target: "es2022", outfile: "dist/chatLib.js", sourcemap: watch, logLevel: LOG, minify: !watch };
/** Video por código: el multiplexor MP4 corre DENTRO de la página del navegador, así que viaja como archivo en media/video/vendor (no se empaqueta ni se descarga Chromium: puppeteer-core usa el Chrome/Edge instalado). */
const copyMuxer = () => { fs.mkdirSync("media/video/vendor", { recursive: true }); fs.copyFileSync("node_modules/mp4-muxer/build/mp4-muxer.js", "media/video/vendor/mp4-muxer.js"); fs.copyFileSync("node_modules/mp4-muxer/LICENSE", "media/video/vendor/mp4-muxer.LICENSE"); };
/** OCR: el hilo de tesseract.js (con el núcleo WebAssembly) va en dist/ocr-worker.js; tesseract.js 5.1.1 pide siempre los núcleos normales (también en modo LSTM), así que los dos «-lstm» quedan vacíos; el .wasm de cada núcleo viaja junto al script. */
const ocrEmpty = "./scripts/empty.cjs";
const ocr = {
  entryPoints: ["node_modules/tesseract.js/src/worker-script/node/index.js"],
  bundle: true, platform: "node", format: "cjs", target: "node18", outfile: "dist/ocr-worker.js", minify: !watch, logLevel: LOG,
  alias: { "tesseract.js-core/tesseract-core-simd-lstm": ocrEmpty, "tesseract.js-core/tesseract-core-lstm": ocrEmpty },
};
/** OCR: datos de idioma (español e inglés, LSTM) y pdf.js (el de unpdf) viajan como archivos: nada se descarga en el primer uso. */
const copyOcr = () => {
  fs.mkdirSync("media/ocr/lang", { recursive: true }); fs.mkdirSync("media/ocr/vendor", { recursive: true });
  for (const l of ["spa", "eng"]) { fs.copyFileSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `media/ocr/lang/${l}.traineddata.gz`); }
  fs.copyFileSync("node_modules/unpdf/dist/pdfjs.mjs", "media/ocr/vendor/pdfjs.mjs");
  // el núcleo de tesseract busca su .wasm junto al script que lo carga (dist/)
  fs.mkdirSync("dist", { recursive: true });
  for (const w of ["tesseract-core-simd.wasm", "tesseract-core.wasm"]) fs.copyFileSync("node_modules/tesseract.js-core/" + w, "dist/" + w);
};
/** SQLite (sql.js) carga su .wasm en runtime desde dist/. */
const copyWasm = () => { fs.mkdirSync("dist", { recursive: true }); fs.copyFileSync("node_modules/sql.js/dist/sql-wasm.wasm", "dist/sql-wasm.wasm"); };

/** Historias con personajes 3D: three.js + GLTFLoader (la dependencia que ya hay) en UN archivo que la página del video carga solo si la historia tiene un personaje 3D. */
const three = { entryPoints: ["scripts/three-entrada.js"], bundle: true, platform: "browser", format: "iife", target: "es2022", outfile: "media/video/vendor/pradera-three.js", minify: true, logLevel: LOG };
const copyThree = () => { fs.mkdirSync("media/video/vendor", { recursive: true }); fs.copyFileSync("node_modules/three/LICENSE", "media/video/vendor/three.LICENSE"); };

if (watch) {
  copyWasm(); copyMuxer(); copyOcr(); copyThree(); await esbuild.build(three);
  const [a, b, c, d, e, f] = await Promise.all([esbuild.context(ext), esbuild.context(web), esbuild.context(ocr), esbuild.context(pedir), esbuild.context(chatLib),esbuild.context(codexProxy)]);
  await Promise.all([a.watch(), b.watch(), c.watch(), d.watch(), e.watch(),f.watch()]);
  console.log("watching…");
} else {
  await Promise.all([esbuild.build(ext), esbuild.build(web), esbuild.build(ocr), esbuild.build(three), esbuild.build(pedir), esbuild.build(chatLib),esbuild.build(codexProxy)]);
  copyWasm(); copyMuxer(); copyOcr(); copyThree();
}
