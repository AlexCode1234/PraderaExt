// Genera las miniaturas del catálogo de estilos de video (media/video/miniaturas/<estilo>.webp) y media/video/catalogo.json.
// Cada miniatura es UN cuadro determinista (formato nativo del estilo con sus datos de muestra, 270x480) dibujado con el mismo código del render.
// El catálogo guarda la huella de todo lo que cambia el dibujo: si algo cambia y no se regeneró, la prueba «miniaturas al día» falla.
//   node scripts/gen-miniaturas.mjs        (npm run catalogo)
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
await esbuild.build({ entryPoints: ["src/runner/video.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: path.resolve("test/.out/video-cli.cjs"), logLevel: "silent" });
await esbuild.build({ entryPoints: ["src/runner/guion.ts"], bundle: true, platform: "node", format: "cjs", target: "node18", outfile: path.resolve("test/.out/guion-mod.cjs"), logLevel: "silent" });
const { probeGuiones } = require(path.resolve("test/.out/video-cli.cjs"));
const G = require(path.resolve("test/.out/guion-mod.cjs"));
const cat = G.catalogo(), dir = path.join(cat.dir, "miniaturas");
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const ids = Object.keys(cat.estilos), items = ids.map(id => { const { guion, t } = G.guionMiniatura(id, cat); return { guion, times: [t], thumb: { width: G.MINIATURA.width, height: G.MINIATURA.height, type: G.MINIATURA.type, quality: G.MINIATURA.quality, dir, base: id } }; });
const { results } = await probeGuiones(items);
const out = { version: 1, nota: "Generado por scripts/gen-miniaturas.mjs. No editar a mano.", miniatura: G.MINIATURA, estilos: [], formatos: [], anuncios: [] };
results.forEach((r, i) => {
  if (!r.ok) throw new Error(`No pude dibujar la miniatura de ${ids[i]}: ${r.error}`);
  const e = cat.estilos[ids[i]], f = r.frames[0];
  out.estilos.push({ id: e.id, nombre: e.nombre, usos: e.usos, redes: e.redes, aspectos: e.aspectos, formatoNativo: e.formatoNativo, costo: e.costo, genero: e.audio.genero, fuentes: [...new Set(Object.values(e.fuentes))], miniatura: `miniaturas/${e.id}.webp`, huella: G.huellaEstilo(e.id, cat), bytes: f.thumbBytes });
});
for (const f of Object.values(cat.formatos)) out.formatos.push({ id: f.id, nombre: f.nombre, usos: f.usos, durMin: f.durMin, campos: f.campos.map(c => c.clave) });
for (const a of Object.values(cat.anuncios)) out.anuncios.push({ id: a.id, nombre: a.nombre, variantes: cat.variantes, campos: a.campos.map(c => c.clave) });
fs.writeFileSync(path.join(cat.dir, "catalogo.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`${ids.length} miniaturas en ${dir} (${out.estilos.reduce((s, e) => s + e.bytes, 0)} bytes) + catalogo.json`);
