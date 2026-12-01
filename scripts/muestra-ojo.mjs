// OJO DEL ANIMADOR sobre la muestra del animador (2026-11-21): toma escenas YA animadas del guion guardado, renderiza su hoja (5 cuadros, zonas marcadas) y se
// la muestra al MISMO modelo (Opus por el CLI de Claude con la herramienta Read sobre la carpeta de la hoja) para que corrija (máx. 2 vueltas). Mide antes y
// después y, si alguna escena cambió, guarda el guion (luego: node scripts/muestra-animador.mjs --reusar para re-renderizar).
//   node scripts/muestra-ojo.mjs [--escenas=3,5] [--max-llamadas=4] [--guion=…guion.json]
import { build } from "esbuild";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), req = createRequire(import.meta.url);
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const guionJson = path.resolve(arg("guion", path.join(os.homedir(), "Pradera", "videos", "muestra-animador-2026-11-21.guion.json")));
const escenas = arg("escenas", "3,5").split(",").map(Number), MAX = Number(arg("max-llamadas", "4")), carpeta = path.join(path.dirname(guionJson), "ojo-animador-2026-11-21");
const bundle = path.join(root, "test/.out/muestra-ojo.cjs");
fs.writeFileSync(path.join(root, "test/.out/muestra-ojo-entrada.ts"), `export { revisarConOjo, pedidoDeSpec, abrirValidador, zonasDeAspecto, paletaDeGuion } from "../../src/runner/simulacion"; export { catalogo } from "../../src/runner/guion";`);
await build({ entryPoints: [path.join(root, "test/.out/muestra-ojo-entrada.ts")], bundle: true, platform: "node", format: "cjs", alias: { vscode: path.join(root, "test/vscode-stub.ts") }, outfile: bundle, logLevel: "error", external: ["better-sqlite3"] });
const M = req(bundle), cat = M.catalogo(), guion = JSON.parse(fs.readFileSync(guionJson, "utf8"));
const ACCION = {
  1: { sujetos: "quince esferas de neuronas (organoides)", accion: "flotan sueltas y lanzan filamentos que se conectan entre ellas y laten", momento_clave: "las quince se encienden a la vez como una sola red" },
  2: { sujetos: "un agente (un punto con nariz) en una grilla de 6x6 con paredes", accion: "huele la comida, gira, avanza y choca una vez con una pared", momento_clave: "dobla en la esquina correcta y se come la comida: +2" },
  3: { sujetos: "una red neuronal diminuta con 8 nodos ocultos", accion: "recibe una señal que viaja nodo a nodo y los enciende de a uno", momento_clave: "los 8 nodos encendidos se ven chicos dentro de un marco enorme rotulado IA" },
  4: { sujetos: "dos medidores de puntaje, uno del cultivo y uno de la red", accion: "se llenan episodio a episodio y compiten de cerca", momento_clave: "el del cultivo termina 1,25 veces más alto que el de la red" },
  5: { sujetos: "una lupa sobre una hoja de preprint", accion: "barre las líneas del documento buscando la palabra HIVE", momento_clave: "no encuentra nada: aparece un contador en cero coincidencias" },
};
let llamadas = 0;
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|CLAUDECODE)/i.test(k)));
/** El MISMO modelo (Opus por el CLI de Claude) mirando la hoja: la herramienta Read solo sobre la carpeta de las hojas. */
const ver = (sistema, prompt, ruta) => new Promise((res, rej) => {
  if (llamadas >= MAX) return rej(new Error(`tope de ${MAX} llamadas`));
  const n = ++llamadas, t0 = Date.now(); console.log(`  [ojo] llamada ${n}/${MAX} → claude-opus-5-5 mira ${path.basename(ruta)}`);
  const p = spawn("claude", ["-p", "--output-format", "json", "--model", "claude-opus-5-5", "--allowedTools", "Read", "--add-dir", `"${path.dirname(ruta)}"`], { shell: true, env, cwd: path.dirname(ruta), stdio: ["pipe", "pipe", "pipe"] });
  let o = "", e = ""; p.stdout.on("data", d => (o += d)); p.stderr.on("data", d => (e += d));
  p.on("close", code => { try { const j = JSON.parse(o); console.log(`  [ojo] llamada ${n} lista en ${((Date.now() - t0) / 1000).toFixed(0)} s`); return j.is_error ? rej(new Error(String(j.result).slice(0, 300))) : res(String(j.result ?? "")); } catch { return code === 0 ? res(o) : rej(new Error((e || o).slice(0, 300))); } });
  p.stdin.end(`${sistema}\n\n---\n\n${prompt}`);
});
const nivel = { nombre: "claude-opus-5-5", fijo: true, ia: () => Promise.reject(new Error("en esta muestra el ojo mira la imagen")) };
const v = await M.abrirValidador(), informe = [];
try {
  const paleta = M.paletaDeGuion(guion, cat);
  await Promise.all(escenas.map(async n => {
    const e = guion.escenas[n - 1], cap = e.datos.capa ? { tipo: e.datos.capa, texto: e.datos.rotulo ?? "", ...(e.datos.valor ? { valor: e.datos.valor } : {}) } : undefined;
    const p = M.pedidoDeSpec({ escena: n, ...ACCION[n], estilo: e.datos.estilo ?? "2d", paleta, dur: 7, aspecto: guion.aspecto, red: guion.red, ...(cap ? { capa: cap } : {}) });
    const r = await M.revisarConOjo(p, e.datos.codigo, nivel, { validador: v, ojo: { ver, carpeta }, aviso: l => console.log(l) });
    informe.push({ escena: n, modo: r.ojo.modo, vueltas: r.ojo.vueltas, corrigio: r.ojo.corrigio, antes: { movimiento: r.ojo.antes.movimiento, zonaTexto: r.ojo.antes.zonaTexto }, despues: { movimiento: r.ojo.despues.movimiento, zonaTexto: r.ojo.despues.zonaTexto }, notas: r.ojo.notas, hojas: r.ojo.hojas });
    if (r.ojo.corrigio) e.datos.codigo = r.codigo;
  }));
} finally { await v.cerrar(); }
informe.sort((a, b) => a.escena - b.escena);
console.log(JSON.stringify({ llamadas, informe }, null, 1));
fs.writeFileSync(path.join(carpeta, "informe-ojo.json"), JSON.stringify({ llamadas, informe }, null, 2));
if (informe.some(x => x.corrigio)) { fs.writeFileSync(guionJson, JSON.stringify(guion, null, 2)); console.log("guion actualizado:", guionJson); }
