// Prueba real de «Sacar noticias de un sitio»: node scripts/probar-noticias.mjs <url> [<url>…]
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import path from "node:path";

const urls = process.argv.slice(2);
if (!urls.length) { console.error("uso: node scripts/probar-noticias.mjs <url> [<url>…]"); process.exit(1); }
const out = path.resolve("test/.out/office.mjs");
await build({ entryPoints: ["src/runner/office.ts"], bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "error", banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } });
const { runWeb } = await import(pathToFileURL(out).href);
for (const url of urls) {
  try {
    const rows = await runWeb({ id: "x", kind: "web", title: "", op: "articles", url, limit: 30 });
    const dated = rows.filter(r => r.fecha).length;
    console.log(`\n${url}\n  ${rows.length} noticias · ${dated} con fecha`);
    for (const r of rows.slice(0, 2)) console.log("  -", r.fecha || "(sin fecha)", "|", r.titulo.slice(0, 70), "|", r.url.slice(0, 60));
  } catch (e) { console.log(`\n${url}\n  ERROR: ${e.message.slice(0, 160)}`); }
}
