/**
 * Pruebas de la fuente ÚNICA del panel (0.23.0, las llama test/harness.ts). Sin navegador:
 *  - src/panelMarkup.ts (`cuerpoPanel`) es lo que usa el panel real, y test/preview.html se GENERA de ahí (test/compilar.mjs): nunca se desalinean;
 *  - todo `$("#id")` que webview/main.ts usa al cargar existe en ese marcado;
 *  - el host simulado de la página de pruebas contesta cada mensaje que el webview manda al cargar y por el que espera respuesta.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as vm from "node:vm";
import { cuerpoPanel } from "../src/panelMarkup";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;

/** Ids de elementos que main.ts busca en el nivel superior (al cargar). Un `$("#x")` dentro de una función se resuelve más tarde y no cuenta. */
export function idsAlCargar(fuente: string): string[] {
  const ids = new Set<string>();
  for (const linea of fuente.split("\n")) {
    if (!linea || /^[\s/*}]/.test(linea) || /^(export )?(async )?function\b/.test(linea)) continue;   // solo sentencias del nivel superior (sin sangría ni declaraciones de función)
    for (const m of linea.matchAll(/\$(?:<[^>(]*>)?\(\s*["']#([\w-]+)["']/g)) ids.add(m[1]);
    for (const m of linea.matchAll(/getElementById\(\s*["']([\w-]+)["']\)/g)) ids.add(m[1]);
  }
  return [...ids];
}
/** Tipos de mensaje que main.ts manda al host al cargar (`post({ type: "X" })` en el nivel superior) y si abre con el latido (que manda `ping`). */
export function mensajesAlCargar(fuente: string): string[] {
  const tipos = new Set<string>();
  for (const linea of fuente.split("\n")) {
    if (!/^(post|vscode\.postMessage)\(/.test(linea) && !/^latido\.verificar\(\)/.test(linea)) continue;       // solo sentencias sueltas del nivel superior
    for (const m of linea.matchAll(/\bpost\(\{\s*type:\s*"([\w:.-]+)"/g)) tipos.add(m[1]);
    if (/^latido\.verificar\(\)/.test(linea)) tipos.add("ping");
  }
  return [...tipos];
}

/** Lo que el webview ESPERA recibir de vuelta, por cada mensaje que manda al cargar. Un mensaje nuevo al cargar debe clasificarse aquí (con respuesta o sin ella). */
const RESPUESTA_ESPERADA: Record<string, string[]> = { ready: ["state", "tools", "theme"], ping: ["pong"] };
const SIN_RESPUESTA: string[] = [];

export async function panelMarkupTests(ok: Ok, eq: Eq, _tmp: string, root: string): Promise<void> {
  console.log("panel: fuente única del marcado y página de pruebas");
  const marcado = cuerpoPanel({ version: "9.9.9" });
  const main = fs.readFileSync(path.join(root, "webview", "main.ts"), "utf8");
  const panelTs = fs.readFileSync(path.join(root, "src", "panel.ts"), "utf8");
  const plantilla = fs.readFileSync(path.join(root, "test", "preview.plantilla.html"), "utf8");
  const preview = fs.readFileSync(path.join(root, "test", "preview.html"), "utf8");
  const idsDe = (h: string) => new Set([...h.matchAll(/\bid="([\w-]+)"/g)].map(m => m[1]));

  ok("cuerpoPanel muestra la versión y trae los controles de la cabecera", marcado.includes(">v9.9.9<") && ["bAdd", "bGoalBot", "bTpl", "bTools", "bVid", "bAgent", "bNight"].every(i => idsDe(marcado).has(i)));
  ok("el panel real arma su cuerpo con cuerpoPanel() y ya no lo repite a mano", /cuerpoPanel\(\{ version: this\.version\.actual \}\)/.test(panelTs) && !/id="bGoalBot"/.test(panelTs) && !/id="pbar"/.test(panelTs));
  ok("la plantilla de la página de pruebas no repite el cuerpo (solo el marcador) y el host simulado sí está", plantilla.includes("<!--CUERPO_PANEL-->") && !/id="bGoalBot"/.test(plantilla) && /window\.acquireVsCodeApi/.test(plantilla));
  ok("test/preview.html está al día: es la plantilla con cuerpoPanel() dentro (si falla: node test/compilar.mjs)", preview === plantilla.replace("<!--CUERPO_PANEL-->", cuerpoPanel({ version: "prueba" })));

  // ---- los ids que main.ts usa al cargar existen en el marcado (y, por tanto, en la página de pruebas)
  const usados = idsAlCargar(main), enMarcado = idsDe(marcado), enPreview = idsDe(preview);
  ok("main.ts busca al cargar al menos los ids de siempre (la regla de extracción no se quedó ciega)", usados.length >= 10 && ["c", "log", "addPop", "bAdd", "bGoalBot", "panel", "roster", "drawer", "bAgent", "bReload", "bNight", "drop", "pbar"].every(i => usados.includes(i)), usados.join(","));
  eq("todo $(\"#id\") de main.ts al cargar existe en el marcado del panel", usados.filter(i => !enMarcado.has(i)), []);
  eq("…y en la página de pruebas generada", usados.filter(i => !enPreview.has(i)), []);
  ok("el marcado no repite ids", [...marcado.matchAll(/\bid="([\w-]+)"/g)].length === enMarcado.size);

  // ---- el host simulado contesta lo que el webview pregunta al cargar (se ejecuta su <script> en un contexto aislado, sin navegador)
  const alCargar = mensajesAlCargar(main);
  ok("main.ts manda `ready` y `ping` (latido) al cargar", alCargar.includes("ready") && alCargar.includes("ping"), alCargar.join(","));
  eq("todo mensaje que main.ts manda al cargar está clasificado (con respuesta esperada o sin ella)", alCargar.filter(t => !(t in RESPUESTA_ESPERADA) && !SIN_RESPUESTA.includes(t)), []);

  const script = [...preview.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1])[0] ?? "";
  const recibidos: Array<{ type: string; [k: string]: unknown }> = [];
  const ctx: Record<string, unknown> = {
    postMessage: (m: { type: string }) => { recibidos.push(m); },
    addEventListener: () => {}, location: { search: "" }, URLSearchParams, setTimeout, clearTimeout, Promise, JSON, Date, Math, Object, Array, Set, Map, Number, String, Error, console,
    document: { addEventListener: () => {}, body: { classList: { add: () => {}, remove: () => {} } }, documentElement: { style: { setProperty: () => {}, removeProperty: () => {} } } },
    fetch: async (u: string) => { const f = path.resolve(root, "test", u); return { json: async () => JSON.parse(fs.readFileSync(f, "utf8")) }; },
  };
  ctx.window = ctx;
  let cargo = true;
  try { vm.runInNewContext(script, ctx); } catch (e) { cargo = false; ok("el host simulado de la página de pruebas se ejecuta sin error", false, String((e as Error).message)); }
  if (cargo) {
    const api = (ctx.acquireVsCodeApi as () => { postMessage(m: unknown): Promise<void> })();
    const hasta = async (f: () => boolean, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 20)); return f(); };
    for (const tipo of alCargar.filter(t => t in RESPUESTA_ESPERADA)) {
      const antes = recibidos.length;
      await api.postMessage({ type: tipo });
      const esperados = RESPUESTA_ESPERADA[tipo];
      await hasta(() => esperados.every(e => recibidos.slice(antes).some(r => r.type === e)));
      const llegaron = new Set(recibidos.slice(antes).map(r => r.type));
      eq(`el host simulado contesta «${tipo}» con ${esperados.join(" + ")}`, esperados.filter(e => !llegaron.has(e)), []);
    }
    const antes = recibidos.length; await api.postMessage({ type: "version" });
    ok("el host simulado contesta «version» (el foco de la ventana lo pregunta)", await hasta(() => recibidos.slice(antes).some(r => r.type === "version")));
    const pong = recibidos.find(r => r.type === "pong");
    ok("el pong lleva la misma versión con que se «generó» la página (si no, el latido tapa el panel)", pong?.v === (ctx as { __PRADERA_V?: string }).__PRADERA_V && /window\.__PRADERA_V = "prueba"/.test(script));
  }
}
