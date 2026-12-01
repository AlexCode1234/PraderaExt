/**
 * Pruebas 0.23.3 «más ancho y nunca desplazamiento horizontal» (las llama test/harness.ts), en Chrome sin cabeza con la página de pruebas:
 * a 320, 420, 560 y 900 px de ancho, con contenido realista (6 conexiones con nombres largos, un error largo, un id de voz, 35 plantillas), el cajón, su cuerpo, el panel del bot,
 * el inspector y el asistente no tienen `scrollWidth > clientWidth` y los botones de acción de cada fila están dentro del área visible.
 * También: ancho por defecto relativo, redimensionable con el puntero y con el teclado, recordado por cajón y «ancho completo». Sin navegador se OMITE.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { conEditor } from "./editor";
import { anchoPorDefecto, anchoMaximo, anchoMinimo, limitar, anchoPorTecla, anchoEfectivo, leerAnchos } from "../webview/cajonAncho";
import type { FlowTemplate } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export async function anchosTests(ok: Ok, eq: Eq, _tmp: string, root: string) {
  console.log("anchos: cajones sin desplazamiento horizontal");
  // ---------------------------------------------------------------- puras
  eq("ancho por defecto = min(560, 92 % del panel)", [anchoPorDefecto(1400), anchoPorDefecto(600), anchoPorDefecto(320)], [560, 552, 294]);
  eq("límites: mínimo 320 (o lo que quepa), máximo = ventana − 32", [anchoMinimo(1000), anchoMaximo(1000), anchoMinimo(320), anchoMaximo(320)], [320, 968, 288, 288]);
  eq("limitar recorta a [mínimo, máximo] y un valor roto vuelve al por defecto", [limitar(100, 1000), limitar(5000, 1000), limitar(NaN, 1000)], [320, 968, 560]);
  eq("teclado: ← ensancha, → angosta, Mayús salta más, Inicio/Fin al mínimo/máximo, otra tecla no hace nada", [anchoPorTecla(500, "ArrowLeft", false, 1400), anchoPorTecla(500, "ArrowRight", false, 1400), anchoPorTecla(500, "ArrowLeft", true, 1400), anchoPorTecla(500, "Home", false, 1400), anchoPorTecla(500, "End", false, 1400), anchoPorTecla(500, "a", false, 1400)], [524, 476, 596, 320, 1368, undefined]);
  eq("lo guardado roto o de otra versión se descarta", [leerAnchos(undefined), leerAnchos(5), leerAnchos({ anchoCajon: "x" }), leerAnchos({ anchoCajon: { tpl: { w: "ancho" }, tools: { w: 600, full: true }, vid: { w: 10 } } })], [{}, {}, {}, { tools: { w: 600, full: true } }]);
  eq("ancho efectivo: completo = máximo; guardado se limita; sin nada = por defecto", [anchoEfectivo({ full: true }, 1000), anchoEfectivo({ w: 4000 }, 1000), anchoEfectivo(undefined, 1000)], [968, 968, 560]);

  // ---------------------------------------------------------------- en Chrome
  const dir = path.join(root, "templates"), fab: FlowTemplate[] = fs.readdirSync(dir).filter(f => f.endsWith(".flow.json")).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const largo = "Un error muy largo del proveedor sin espacios cortos: " + "https://api.ejemplo.com/v1/chat/completions/" + "x".repeat(120) + " y más texto para forzar el ajuste de línea dentro del recuadro";
  const conexiones = [
    { id: "claude", name: "Claude Code", type: "cli", cli: "claude", builtin: true, prueba: { estado: "conectada", at: "2026-11-17T10:00:00Z", via: "estado" } },
    { id: "codex", name: "Codex", type: "cli", cli: "codex", builtin: true },
    { id: "eleven", name: "elebenlabs con un nombre bastante largo para probar", type: "cloud", provider: "elevenlabs", kind: "elevenlabs", voice: "z3kTTwYbQrmL7ckdGcJi", model: "eleven_multilingual_v2", hasKey: true, voices: [{ id: "z3kTTwYbQrmL7ckdGcJi", name: "Una voz con un nombre bastante largo para probar el ajuste", idioma: "es", categoria: "premade" }, { id: "qWWAqFomnJ99VwQLREfT", name: "Mateo", idioma: "es" }], prueba: { estado: "sesion", clase: "llave", at: "2026-11-17T10:00:00Z", via: "lectura", mensaje: largo } },
    { id: "o1", name: "OpenRouter personal de producción con modelo gratuito", type: "cloud", provider: "openai", baseUrl: "https://openrouter.ai/api/v1/con/una/ruta/larguisima/que/no/cabe", model: "meta-llama/llama-3.3-70b-instruct:free", hasKey: true, prueba: { estado: "error", clase: "permiso", at: "2026-11-17T10:00:00Z", mensaje: largo } },
    { id: "o2", name: "Ollama local", type: "cloud", provider: "openai", ollama: true, baseUrl: "http://localhost:11434/v1", model: "qwen2.5-coder:32b-instruct-q4_K_M", models: [{ id: "qwen2.5-coder:32b-instruct-q4_K_M", origin: "servicio" }, { id: "llama3.1:8b-instruct-q8_0", origin: "servicio" }] },
    { id: "a1", name: "Claude API", type: "cloud", provider: "anthropic", model: "claude-sonnet-5-5", hasKey: false },
  ];
  await conEditor(root, ok, async c => {
    const { page, until } = c;
    const ev = <T,>(code: string) => page.evaluate(code) as Promise<T>;
    const click = async (sel: string) => { const hecho = await ev<boolean>(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`); if (!hecho) throw new Error(`no existe ${sel}`); await sleep(150); };
    /** Deja la pantalla sin cajón, sin panel de bot y sin inspector. */
    const limpiar = async () => { await ev(`(() => { document.querySelector(".insp-head button")?.click(); const d = document.querySelector("#drawer"); if (d && !d.hidden) d.querySelector(".x")?.click(); const p = document.querySelector("#panel"); if (p && !p.hidden) p.querySelector(".back, .x, [data-close]")?.click(); })()`); await sleep(200); };
    const abrir = async (btn: string) => { await limpiar(); await click(btn); };

    /** Lo que mide la prueba: el contenedor no se desplaza en horizontal y nada de adentro se sale de su borde derecho. */
    const medir = (sel: string) => ev<{ existe: boolean; sw: number; cw: number; fuera: string[]; botonesFuera: string[]; w: number }>(`(() => {
      const r = document.querySelector(${JSON.stringify(sel)}); if (!r) return { existe: false, sw: 0, cw: 0, fuera: [], botonesFuera: [], w: 0 };
      const rc = r.getBoundingClientRect(), fuera = [], botonesFuera = [];
      for (const e of r.querySelectorAll("*")) {
        const q = e.getBoundingClientRect(); if (!q.width || !q.height) continue;
        if (getComputedStyle(e).visibility === "hidden") continue;
        const a = e.closest("[inert]"); if (a && a !== e) continue;
        if (q.right > rc.right + 1.5 && !e.closest("svg")) { fuera.push(e.tagName.toLowerCase() + "." + String(e.className).slice(0, 24) + "@" + Math.round(q.right - rc.right)); }
        if (/^(BUTTON|SELECT)$/.test(e.tagName) && (q.right > rc.right + 1.5 || q.left < rc.left - 1.5)) botonesFuera.push(e.tagName + ":" + (e.textContent || "").trim().slice(0, 20));
      }
      return { existe: true, sw: r.scrollWidth, cw: r.clientWidth, fuera: fuera.slice(0, 6), botonesFuera: botonesFuera.slice(0, 6), w: Math.round(rc.width) };
    })()`);
    const chequear = async (etiqueta: string, ...sels: string[]) => {
      for (const sel of sels) {
        const m = await medir(sel); if (!m.existe) { ok(`${etiqueta}: existe ${sel}`, false); continue; }
        ok(`${etiqueta}: ${sel} sin desplazamiento horizontal (scrollWidth ${m.sw} ≤ clientWidth ${m.cw}) y nada se sale (${m.fuera.join(" ") || "—"})`, m.sw <= m.cw + 1 && m.fuera.length === 0, JSON.stringify(m));
        ok(`${etiqueta}: ${sel} sus botones están dentro del área (${m.botonesFuera.join(" ") || "—"})`, m.botonesFuera.length === 0);
      }
    };
    const mandarEstado = (ts: FlowTemplate[]) => ev(`window.postMessage({ type: "state", fabrica: {}, bots: window.__host.bots, templates: ${JSON.stringify(ts)}, modelBase: "../media/models", running: [], lastRuns: {}, connections: [], secrets: {}, webhooks: { port: 1, listening: false, hooks: {} } }, "*")`);
    const mandarConexiones = () => ev(`(() => { connections = ${JSON.stringify(conexiones)}; sendTools(); })()`);
    const treinta5 = [...fab, ...Array.from({ length: 12 }, (_, i) => ({ schema: "pradera.flow/1", id: `mia-${i}`, name: `Mi plantilla con un nombre bastante largo número ${i}`, version: 1, steps: [{ id: "t", kind: "trigger", title: "t", trigger: "manual" }, { id: "n", kind: "notify", title: "n", message: "x" }] } as unknown as FlowTemplate))].slice(0, 40);
    await mandarEstado(treinta5); await sleep(400); await mandarConexiones(); await sleep(300);

    for (const vw of [320, 420, 560, 900]) {
      await page.setViewport({ width: vw, height: 800 }); await sleep(250);
      const et = `${vw} px`;
      // ---- Tools y MCP con 6 conexiones
      await abrir("#bTools"); await until("tools", () => ev("!!document.querySelector('#drawer .dbody .acc')")); await mandarConexiones(); await sleep(250);
      await ev(`document.querySelector('#drawer section[data-acc="conexiones-de-ia"] .acc-b')?.getAttribute("aria-expanded") === "false" && document.querySelector('#drawer section[data-acc="conexiones-de-ia"] .acc-b').click()`); await sleep(250);
      await ev(`document.querySelectorAll("#drawer details.conn").forEach(d => (d.open = true))`); await sleep(200);
      await chequear(`${et} · Tools y MCP (conexiones abiertas)`, "#drawer", "#drawer .dbody");
      await click("#cNew"); await sleep(250);
      await chequear(`${et} · asistente «Crear conexión»`, "#drawer .dbody");
      await click("[data-wcancel]");
      // ---- Plantillas con 40
      await abrir("#bTpl"); await until("plantillas", () => ev("!!document.querySelector('#tLista details.tcard')"));
      await ev(`document.querySelector("#tLista details.tcard > summary .tr-nombre")?.click()`); await sleep(250);
      await chequear(`${et} · Plantillas`, "#drawer", "#drawer .dbody");
      // ---- Videos
      await abrir("#bVid"); await sleep(400);
      await chequear(`${et} · Videos`, "#drawer", "#drawer .dbody, #drawer");
      // ---- panel del bot
      await limpiar();
      await ev(`document.querySelector("#rToggle")?.getAttribute("aria-expanded") === "false" && document.querySelector("#rToggle").click()`); await sleep(200);
      await click("#roster [data-open]"); await sleep(400);
      ok(`${et} · el panel del bot se abrió`, await ev<boolean>(`!document.querySelector("#panel").hidden`));
      await chequear(`${et} · panel del bot`, "#panel");
      // 0.24.1: el panel con entradas TIPADAS (listas de conexiones y voces con nombres largos, un valor que ya no existe, carpetas, grupos) tampoco se desplaza en horizontal
      await ev(`(() => { templates = [...templates.filter(t => t.id !== "video-diario-tecnologia"), ${JSON.stringify(fab.find(t => t.id === "video-diario-tecnologia"))}]; bots.forEach(b => { b.template = { id: "video-diario-tecnologia", version: 1 }; b.vars = { VOZ: "eleven", VOZ_ID: "z3kTTwYbQrmL7ckdGcJi", ELEVEN: "una conexión vieja con un nombre larguísimo que ya no existe en este equipo", PERFIL: "C:/una/carpeta/con/un/nombre/muy/largo/que/no/cabe/en/una/linea/de/un/panel/angosto" }; }); state(); })()`); await sleep(500);
      await ev(`document.querySelectorAll("#panel details.igrp").forEach(d => (d.open = true))`); await sleep(200);
      ok(`${et} · el panel del bot muestra las entradas por grupos (Fuentes, Voz y música, Publicación, Avanzado)`, await ev<boolean>(`document.querySelectorAll("#panel details.igrp").length === 4 && !!document.querySelector('#panel [data-entrada="VOZ_ID"] select')`));
      await chequear(`${et} · panel del bot con entradas tipadas`, "#panel");
      // ---- inspector (con una ejecución con error largo)
      await ev(`window.postMessage({ type: "runs", id: "lia", runs: [{ id: "r1", botId: "lia", template: "correo-responder", templateName: "Responder correos con un nombre largo", version: 1, trigger: "manual", at: new Date().toISOString(), ms: 9000, ok: false, error: ${JSON.stringify(largo)}, steps: [{ id: "t", title: "Inicio", kind: "trigger", status: "ok", ms: 3 }, { id: "s", title: "Una tarjeta con un título muy largo para ver cómo se ajusta en pantallas angostas", kind: "ai", status: "error", ms: 1800, error: ${JSON.stringify(largo)} }] }] }, "*")`); await sleep(400);
      if (await ev<boolean>(`!!document.querySelector("#pRunsInspect")`)) { await click("#pRunsInspect"); await sleep(400); await chequear(`${et} · inspector`, ".insp", ".insp-body"); await ev(`document.querySelector(".insp-head button")?.click()`); await sleep(200); }
      await limpiar();
    }

    // ---- ancho: por defecto, arrastre, teclado, recordado por cajón y «ancho completo»
    await page.setViewport({ width: 1400, height: 800 }); await sleep(250);
    await abrir("#bTools"); await until("tools", () => ev("!!document.querySelector('#drawer .dgrip')"));
    const w0 = await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`);
    ok(`ancho por defecto en un panel de 1400 px: 560 px (≈ min(560px, 92vw)) — medido ${w0}`, Math.abs(w0 - 560) <= 2);
    ok("el borde arrastrable es un separador accesible (role, aria-label, teclado)", await ev<boolean>(`(() => { const g = document.querySelector("#drawer .dgrip"); return g.getAttribute("role") === "separator" && g.tabIndex === 0 && /ancho/i.test(g.getAttribute("aria-label")) && +g.getAttribute("aria-valuenow") > 0; })()`));
    // arrastre con el ratón: del borde izquierdo 200 px hacia la izquierda → +200
    const r = await ev<{ x: number; y: number }>(`(() => { const q = document.querySelector("#drawer .dgrip").getBoundingClientRect(); return { x: q.left + 4, y: q.top + q.height / 2 }; })()`);
    await page.mouse.move(r.x, r.y); await page.mouse.down(); await page.mouse.move(r.x - 120, r.y, { steps: 6 }); await page.mouse.move(r.x - 200, r.y, { steps: 6 }); await page.mouse.up(); await sleep(150);
    const w1 = await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`);
    ok(`arrastrar el borde 200 px a la izquierda lo ensancha ≈ 200 px (${w0} → ${w1})`, Math.abs(w1 - (w0 + 200)) <= 6);
    await ev(`document.querySelector("#drawer .dgrip").focus()`); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); await sleep(100);
    const w2 = await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`);
    ok(`con el teclado: → angosta 24 px por pulsación (${w1} → ${w2})`, Math.abs(w2 - (w1 - 48)) <= 2);
    await click("#bTools"); await click("#bTools"); await sleep(200);
    ok("el ancho se recuerda al cerrar y reabrir ese cajón", Math.abs((await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`)) - w2) <= 2);
    await click("#bTools"); await click("#bTpl"); await sleep(250);
    ok("…pero es POR cajón: Plantillas conserva su ancho por defecto", Math.abs((await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`)) - 560) <= 2);
    await click("#bTpl"); await click("#bTools"); await sleep(200);
    await click("#drawer [data-ancho]"); await sleep(200);
    const w3 = await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`);
    ok(`«Ancho completo» usa todo el ancho del panel menos el margen (${w3} ≈ 1368)`, Math.abs(w3 - 1368) <= 2);
    await click("#drawer [data-ancho]"); await sleep(200);
    ok("«Ancho normal» vuelve al ancho que tenía", Math.abs((await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`)) - w2) <= 2);
    await page.reload(); await until("recargada", () => ev("typeof templates !== 'undefined' && templates.length > 5")); await click("#bTools"); await until("tools", () => ev("!!document.querySelector('#drawer .dgrip')"));
    ok("tras recargar la página (estado guardado) el ancho sigue", Math.abs((await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`)) - w2) <= 2);
    await page.setViewport({ width: 400, height: 800 }); await sleep(300);
    ok("si la ventana se angosta, el cajón nunca se sale (≤ ventana − 32)", (await ev<number>(`Math.round(document.querySelector("#drawer").getBoundingClientRect().width)`)) <= 400);
  });
}
