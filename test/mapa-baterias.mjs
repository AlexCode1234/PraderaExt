/**
 * Mapa «archivo fuente → baterías» para `npm run test:cambios`. Se mantiene AQUÍ y en ningún otro lado.
 *
 * Dos fuentes, en este orden:
 *  1. el grafo de imports de cada archivo de pruebas (se calcula con esbuild: «src/runner/kb.ts lo importa test/base.ts → la batería base-kb lo prueba»), así que
 *     una fuente nueva importada por una prueba queda en el mapa sin tocar nada;
 *  2. las REGLAS de abajo, para lo que se usa sin importarse (plantillas, skills, CSS del webview, la página de pruebas…).
 * Lo que no calce con ninguna → corre TODO (mejor una corrida de más que una regresión sin probar).
 * «Última corrida completa verde» = test/.out/ultima-verde.json (la escribe test/correr.mjs); sin ella también corre todo.
 */
import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
import { RAIZ } from "./compilar.mjs";

const J = (...p) => path.join(RAIZ, ...p);
const rel = f => path.relative(RAIZ, f).split(path.sep).join("/");

/** Baterías que abren la página de pruebas (test/preview.html) en un navegador: dependen del webview, de su CSS y de las plantillas. */
const CON_WEBVIEW = ["editor", "navegacion", "lienzo", "temas", "observa", "panel-markup", "chat"];

/**
 * Reglas para lo que no es un import. Cada una: [patrón del archivo (texto relativo con «/»), baterías]. Se aplican TODAS las que calcen.
 * "todas" = todas las baterías.
 */
export const REGLAS = [
  [/^(webview\/|media\/webview\.css|media\/editor\.css|media\/themes\/)/, CON_WEBVIEW],
  [/^test\/(preview\.plantilla\.html)$/, CON_WEBVIEW],
  [/^templates\//, ["base", "editor", "navegacion", "navegador", "lienzo", "temas", "observa", "objetivo", "praderas"]],
  [/^skills\//, ["base", "objetivo"]],
  [/^schemas\//, ["base", "objetivo", "seguridad"]],
  [/^media\/(video|ocr)\//, "todas"],
  [/^media\/models\//, ["navegacion", "editor"]],
  [/^(package\.json|tsconfig\.json|esbuild\.config\.mjs|scripts\/)/, "todas"],
  // la propia infraestructura de pruebas
  [/^test\/(medidor\.ts|tiempos\.mjs|correr\.mjs|compilar\.mjs|mapa-baterias\.mjs|vscode-stub\.ts|harness\.ts|falsos\/)/, "todas"],
];

/** Carpetas y archivos que se miran para saber qué cambió (la página generada test/preview.html no cuenta: sale de la plantilla y de src/panelMarkup.ts). */
const RAICES = ["src", "webview", "test", "templates", "skills", "media", "schemas", "scripts"];
const SUELTOS = ["package.json", "tsconfig.json", "esbuild.config.mjs"];
const IGNORAR = /(^|\/)(\.out|node_modules|dist)(\/|$)|^test\/preview\.html$/;

function tocados(desde) {
  const lista = [];
  const rec = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name), r = rel(p);
      if (IGNORAR.test(r)) continue;
      if (e.isDirectory()) rec(p); else if (fs.statSync(p).mtimeMs > desde) lista.push(r);
    }
  };
  for (const d of RAICES) if (fs.existsSync(J(d))) rec(J(d));
  for (const f of SUELTOS) if (fs.existsSync(J(f)) && fs.statSync(J(f)).mtimeMs > desde) lista.push(f);
  return lista;
}

/** Grafo de imports de cada archivo de pruebas: { "test/chat.ts": Set(["src/…", "test/chat.ts", …]) }. */
function grafos(archivos) {
  const g = {};
  for (const a of archivos) {
    try {
      const r = esbuild.buildSync({ entryPoints: [J(a)], bundle: true, write: false, metafile: true, packages: "external", platform: "node", format: "cjs", alias: { vscode: J("test/vscode-stub.ts") }, logLevel: "silent" });
      g[a] = new Set(Object.keys(r.metafile.inputs).map(i => i.split("\\").join("/")));
    } catch { g[a] = null; }                      // si no compila, esa batería corre siempre
  }
  return g;
}

/** → { baterias: string[] | null (null = todas), nota: string } */
export function bateriasPara(todas, ahora = Date.now()) {
  let sello = null;
  try { sello = JSON.parse(fs.readFileSync(J("test/.out/ultima-verde.json"), "utf8")).at; } catch { /* sin corrida verde previa */ }
  if (!sello) return { baterias: null, nota: "test:cambios: no hay una corrida completa verde registrada (test/.out/ultima-verde.json) → corre todo." };
  const cambiados = tocados(sello);
  if (!cambiados.length) return { baterias: [], nota: `test:cambios: nada cambió desde la última corrida completa verde (hace ${Math.round((ahora - sello) / 60000)} min).` };
  const archivosPrueba = [...new Set(todas.map(b => b.archivo))];
  const g = grafos(archivosPrueba);
  const quedan = new Set(), sinMapa = [];
  for (const f of cambiados) {
    let hubo = false;
    for (const b of todas) {
      const grafo = g[b.archivo];
      if (grafo === null || grafo?.has(f)) { quedan.add(b.nombre); hubo = true; }
    }
    for (const [re, bats] of REGLAS) {
      if (!re.test(f)) continue;
      hubo = true;
      for (const b of todas) if (bats === "todas" || bats.includes(b.nombre)) quedan.add(b.nombre);
    }
    if (!hubo) sinMapa.push(f);
  }
  if (sinMapa.length) return { baterias: null, nota: `test:cambios: ${sinMapa.length} archivo(s) tocado(s) sin baterías en el mapa (${sinMapa.slice(0, 5).join(", ")}${sinMapa.length > 5 ? "…" : ""}) → corre todo. Agrégalos a test/mapa-baterias.mjs si no deberían.` };
  const lista = todas.filter(b => quedan.has(b.nombre)).map(b => b.nombre);
  return { baterias: lista, nota: `test:cambios: ${cambiados.length} archivo(s) tocado(s) desde la última corrida completa verde → ${lista.length} de ${todas.length} baterías.` };
}
