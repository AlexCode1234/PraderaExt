// Prueba real del extractor de productos contra una URL: node scripts/probar-productos.mjs <url>
// (compila antes: npm test deja test/.out/harness.cjs; este script empaqueta lo suyo al vuelo con esbuild)
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import path from "node:path";

const url = process.argv[2];
if (!url) { console.error("uso: node scripts/probar-productos.mjs <url>"); process.exit(1); }
const out = path.resolve("test/.out/office.mjs");
await build({ entryPoints: ["src/runner/office.ts"], bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "error", banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } });
const { runWeb } = await import(pathToFileURL(out).href);
try {
  const rows = await runWeb({ id: "x", kind: "web", title: "", op: "products", url });
  console.log(`${rows.length} producto(s)`);
  console.log(JSON.stringify(rows.slice(0, 5), null, 1));
  if (!rows.length) { const text = await runWeb({ id: "x", kind: "web", title: "", op: "text", url }); console.log("texto legible:", String(text).length, "caracteres ·", JSON.stringify(String(text).slice(0, 200))); }
} catch (e) { console.log("ERROR:", e.message); }
