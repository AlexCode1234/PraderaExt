/**
 * Pruebas del lote «temas» (las llama test/harness.ts): carga y validación de temas, herencia, resolución de tokens (claro, oscuro, nativo),
 * contraste medido, estaciones como modificador, colores de video con respaldo en el tema, y que el CSS use tokens (no colores sueltos).
 * Todo corre sin IDE; el render de video real se OMITE con un mensaje si no hay Chrome ni Edge.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { loadThemeFiles } from "../src/themeFiles";
import {
  validateTheme, validateMod, resolveTheme, deepMerge, deriveUi, fixContrast, auditUi, contrast, ensureContrast, pickText, parseColor, mix, nativeBase, withThemeColors,
  matchMaterial, recolorFor, normSeason, BUILTIN_THEME, UI_KEYS, MAX_PARTICLES, SEASONS, cssName, withThemePalette, MAX_PALETTE,
} from "../src/theme";
import { paletteRgb, bayer4, nearestIndex, quantize, smoothRamp, lowRes } from "../src/themeRender";
import { layoutChips, type ChipBox } from "../webview/chipLayout";
import { GLYPHS, glyphRows } from "../webview/pixelfont";
import type { ThemeDef, ThemeModDef, ThemeConfig, ResolvedTheme, UiTokens } from "../src/types";
import { VIDEO_SCENES, renderVideoDetailed, findBrowser } from "../src/runner/video";
import { FlowRunner } from "../src/runner/engine";
import { CARDS } from "../src/catalog";
import { validateFlow } from "../src/agent/contract";
import { EventEmitter, shown } from "./vscode-stub";
import type { Bot, FlowTemplate, RunEvent } from "../src/types";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const exists = (f: string) => fs.stat(f).then(() => true, () => false);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Variables --vscode-* de un IDE oscuro y de uno claro (valores reales de Dark+ y Light+, más un caso con transparencia). */
const VS_DARK: Record<string, string> = { "--vscode-editor-background": "#1e1e1e", "--vscode-editor-foreground": "#cccccc", "--vscode-descriptionForeground": "#9d9d9d", "--vscode-sideBar-background": "#252526", "--vscode-input-background": "#3c3c3c", "--vscode-button-background": "#0e639c", "--vscode-focusBorder": "#007fd4", "--vscode-testing-iconPassed": "#73c991", "--vscode-errorForeground": "#f48771", "--vscode-editorWarning-foreground": "#cca700" };
const VS_LIGHT: Record<string, string> = { "--vscode-editor-background": "#ffffff", "--vscode-editor-foreground": "#3b3b3b", "--vscode-descriptionForeground": "#717171", "--vscode-sideBar-background": "#f8f8f8", "--vscode-input-background": "#ffffff", "--vscode-button-background": "#005fb8", "--vscode-focusBorder": "#005fb8", "--vscode-testing-iconPassed": "#388a34", "--vscode-errorForeground": "#cd3131", "--vscode-editorWarning-foreground": "#bf8803" };

export async function temasTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  console.log("temas: carga y validación");
  const dir = path.join(root, "media", "themes");
  const { themes, mods, warnings } = loadThemeFiles(dir);
  eq("se cargan los temas de fábrica sin avisos", [themes.map(t => t.id).sort(), warnings], [["anime", "neon-nocturno", "pixel-art", "plastilina"], []]);
  eq("se cargan las cuatro estaciones", mods.map(m => m.id).sort(), ["invierno", "otono", "primavera", "verano"]);
  for (const f of await fs.readdir(dir)) if (f.endsWith(".json")) { const v = validateTheme(JSON.parse(await fs.readFile(path.join(dir, f), "utf8"))); ok(`valida el tema ${f}`, v.ok, v.errors.join("; ")); }
  for (const f of await fs.readdir(path.join(dir, "mods"))) { const v = validateMod(JSON.parse(await fs.readFile(path.join(dir, "mods", f), "utf8"))); ok(`valida el modificador ${f}`, v.ok, v.errors.join("; ")); }
  ok("el tema por defecto que viaja dentro del programa es el archivo anime.json", JSON.stringify(BUILTIN_THEME) === JSON.stringify(JSON.parse(await fs.readFile(path.join(dir, "anime.json"), "utf8"))));

  const base = (): ThemeDef => clone(BUILTIN_THEME);
  const err = (mut: (t: Record<string, any>) => void) => { const t = base() as unknown as Record<string, any>; mut(t); return validateTheme(t).errors.join(" | "); };
  ok("rechaza un color inválido y dice dónde", /world\.day\.sky\.top: color inválido/.test(err(t => { t.world.day.sky.top = "rojo"; })));
  ok("rechaza una rampa de un solo tono", /world\.ramp/.test(err(t => { t.world.ramp = [200]; })));
  ok("rechaza una rampa desordenada", /world\.ramp/.test(err(t => { t.world.ramp = [200, 100, 255]; })));
  ok("rechaza más de 300 partículas", /world\.particles\.count/.test(err(t => { t.world.particles.count = 9999; })));
  ok("rechaza un id con mayúsculas", /id:/.test(err(t => { t.id = "Mi Tema"; })));
  ok("rechaza schema ajeno", /schema/.test(err(t => { t.schema = "otro/1"; })));
  ok("rechaza un token de interfaz desconocido", /ui\.claro\.colorRaro: token desconocido/.test(err(t => { t.ui.claro.colorRaro = "#fff"; })));
  ok("rechaza una sombra con CSS peligroso", /ui\.shadow/.test(err(t => { t.ui.shadow = "0 0 1px red; } body{display:none"; })));
  ok("rechaza una fuente con url()", /ui\.fonts\.mono/.test(err(t => { t.ui.fonts.mono = "url(http://x/y.woff2)"; })));
  ok("rechaza un brillo fuera de rango", /world\.post\[0\]/.test(err(t => { t.world.post = [{ pass: "bloom", strength: 9, radius: 0.5, threshold: 0.3 }]; })));
  ok("rechaza un color de video inválido", /video\.colores\.fondo/.test(err(t => { t.video.colores.fondo = "azul"; })));
  ok("rechaza un tema que no es un objeto", !validateTheme("hola").ok && !validateTheme(null).ok && !validateTheme([]).ok);
  const modErr = (mut: (m: Record<string, any>) => void) => { const m = clone(mods[0]) as unknown as Record<string, any>; mut(m); return validateMod(m).errors.join(" | "); };
  ok("un modificador no puede traer geometría ni modelos", /world\.mesh: un modificador no puede tocar/.test(modErr(m => { m.world.mesh = "otro.glb"; })) && /model/.test(modErr(m => { m.model = "x.glb"; })));
  ok("un modificador no puede cambiar la interfaz", /ui: un modificador no puede traer/.test(modErr(m => { m.ui = {}; })));
  ok("rechaza un tinte fuera de rango", /world\.tint\.sky\.k/.test(modErr(m => { m.world.tint.sky.k = 4; })));

  // un directorio con archivos buenos, malos y rotos
  const bad = path.join(tmp, "temas-malos"); await fs.mkdir(path.join(bad, "mods"), { recursive: true });
  await fs.writeFile(path.join(bad, "roto.json"), "{ esto no es json");
  await fs.writeFile(path.join(bad, "malo.json"), JSON.stringify({ ...base(), id: "malo", world: { day: { sky: { top: "nada" } } } }));
  await fs.writeFile(path.join(bad, "bueno.json"), JSON.stringify({ schema: "pradera.theme/1", id: "bueno", nombre: "Bueno", extends: "anime", ui: { radius: 0.5 } }));
  await fs.writeFile(path.join(bad, "mods", "raro.json"), JSON.stringify({ schema: "pradera.theme.mod/1", id: "raro", nombre: "Raro", tipo: "estacion", world: { terreno: 1 } }));
  const lb = loadThemeFiles(bad);
  eq("un archivo roto o inválido se salta con aviso; el bueno entra; anime siempre está", [lb.themes.map(t => t.id).sort(), lb.mods.length, lb.warnings.length], [["anime", "bueno"], 0, 3]);
  ok("los avisos nombran el archivo y el campo", lb.warnings.some(w => /«malo\.json»/.test(w) && /world\.day\.sky\.top/.test(w)) && lb.warnings.some(w => /«roto\.json»/.test(w)));
  eq("sin carpeta de temas igual queda anime", loadThemeFiles(path.join(tmp, "no-existe")).themes.map(t => t.id), ["anime"]);

  console.log("temas: tema inválido → tema por defecto con aviso");
  const cfg = (c: Partial<ThemeConfig>): Partial<ThemeConfig> => c;
  const r404 = resolveTheme(themes, mods, cfg({ tema: "no-existe" }));
  eq("un tema que no existe cae a anime y avisa", [r404.id, r404.warnings.some(w => /«no-existe» no existe/.test(w))], ["anime", true]);
  const roto = { ...base(), id: "roto", world: { day: { sky: { top: "x" } } } } as unknown as ThemeDef;
  const rRoto = resolveTheme([...themes, roto], mods, cfg({ tema: "roto" }));
  eq("un tema inválido cae a anime y avisa con el campo", [rRoto.id, /no es válido.*world\.day\.sky\.top/.test(rRoto.warnings.join(" "))], ["anime", true]);
  eq("sin configuración: anime claro sin estación y sin avisos", (({ id, variant, mode, season, warnings }) => ({ id, variant, mode, season, warnings }))(resolveTheme(themes, mods, undefined)), { id: "anime", variant: "claro", mode: "claro", season: "ninguna", warnings: [] });
  const rMode = resolveTheme(themes, mods, cfg({ modo: "otro" as never }));
  eq("un modo desconocido vuelve a claro", rMode.mode, "claro");

  console.log("temas: herencia");
  const hijo: ThemeDef = { schema: "pradera.theme/1", id: "hijo", nombre: "Hijo", extends: "anime", world: { ramp: [90, 180] }, ui: { claro: { ink: "#101010", canvas: "#eeeeee", surface: "#ffffff" } } };
  const rH = resolveTheme([...themes, hijo], mods, cfg({ tema: "hijo" }));
  eq("el hijo cambia la rampa y hereda el resto del mundo", [rH.world.ramp, rH.world.outline.color, rH.world.day.sky.top], [[90, 180], "#3a2b52", "#6fbef5"]);
  ok("la tabla de colores del hijo REEMPLAZA a la del padre (no se mezclan): sin el naranja explícito el acento sale derivado", rH.ui.tokens.ink === "#101010" && rH.ui.tokens.accBg !== "#ffe9d6" && !!rH.ui.tokens.accBg);
  eq("herencia con padre inexistente avisa y sigue", resolveTheme([{ ...hijo, extends: "fantasma" }], mods, cfg({ tema: "hijo" })).warnings.some(w => /fantasma/.test(w)), true);
  const a: ThemeDef = { ...hijo, id: "a", extends: "b" }, b: ThemeDef = { ...hijo, id: "b", extends: "a" };
  ok("una herencia circular se corta con aviso", resolveTheme([a, b], mods, cfg({ tema: "a" })).warnings.some(w => /circular/.test(w)));
  eq("deepMerge: objetos se mezclan, listas y valores se reemplazan", deepMerge({ x: { a: 1, b: [1, 2] }, y: 1 }, { x: { b: [3] }, y: 2 }), { x: { a: 1, b: [3] }, y: 2 });

  console.log("temas: resolución de tokens");
  const anime = resolveTheme(themes, mods, cfg({ tema: "anime", modo: "claro" }));
  const explicit = (BUILTIN_THEME.ui as unknown as { claro: UiTokens }).claro;
  eq("anime claro: todos los tokens salen tal cual del archivo (el contraste no obligó a cambiar nada)", anime.ui.tokens, explicit);
  eq("anime claro: colores de siempre", [anime.ui.tokens.ink, anime.ui.tokens.canvas, anime.ui.tokens.acc, anime.ui.tokens.vio, anime.ui.css["--solid"]], ["#2b2440", "#f4f0e9", "#ff8a3d", "#7a5cff", "#fffdf9"]);
  eq("anime claro: estructura de siempre (esquinas, píldora, desenfoque)", [anime.ui.css["--rk"], anime.ui.css["--pill"], anime.ui.css["--blur"], anime.ui.css["--font"].startsWith('"Segoe UI Variable Text"')], ["1", "999px", "10px", true]);
  ok("UI_KEYS: el tema anime claro define todos los tokens conocidos", UI_KEYS.every(k => explicit[k] !== undefined), UI_KEYS.filter(k => explicit[k] === undefined).join(","));
  eq("los nombres de variable CSS salen en kebab-case", [cssName("accD"), cssName("gTrigBg"), cssName("vioSoft2"), cssName("lpFill0"), cssName("inkRgb")], ["--acc-d", "--g-trig-bg", "--vio-soft2", "--lp-fill0", "--ink-rgb"]);
  const dark = resolveTheme(themes, mods, cfg({ tema: "anime", modo: "oscuro" }));
  ok("anime oscuro: texto claro sobre fondo oscuro y todos los tokens definidos", dark.variant === "oscuro" && dark.ui.tokens.ink !== anime.ui.tokens.ink && contrast(dark.ui.tokens.ink, dark.ui.tokens.canvas) > 10 && UI_KEYS.every(k => !!dark.ui.tokens[k]));
  const css = await fs.readFile(path.join(root, "media", "webview.css"), "utf8");
  const rootBlock = /:root\{([\s\S]*?)\n\}/.exec(css)![1];
  const inCss: Record<string, string> = {}; for (const m of rootBlock.matchAll(/(--[\w-]+):([^;]+);/g)) inCss[m[1]] = m[2];
  const diffs = Object.entries(anime.ui.css).filter(([k, v]) => inCss[k] !== v).map(([k, v]) => `${k}: ${inCss[k]} ≠ ${v}`);
  ok("el :root de webview.css (lo que se ve antes de que llegue el tema) es el tema anime claro", diffs.length === 0, diffs.slice(0, 3).join(" | "));

  console.log("temas: modo nativo (variables --vscode-*)");
  const nd = resolveTheme(themes, mods, cfg({ modo: "nativo" }), { vscodeDark: true, vscode: VS_DARK });
  const nl = resolveTheme(themes, mods, cfg({ modo: "nativo" }), { vscodeDark: false, vscode: VS_LIGHT });
  eq("nativo con IDE oscuro: sigue sus colores", [nd.variant, nd.ui.tokens.canvas, nd.ui.tokens.acc, nd.ui.tokens.vio, nd.ui.tokens.ink.startsWith("#c") || nd.ui.tokens.ink.startsWith("#d")], ["oscuro", "#1e1e1e", "#0e639c", "#007fd4", true]);
  eq("nativo con IDE claro: sigue sus colores", [nl.variant, nl.ui.tokens.canvas, nl.ui.tokens.acc, nl.ui.tokens.surface], ["claro", "#ffffff", "#005fb8", "#ffffff"]);
  ok("nativo reacciona al cambio de tema del IDE: otro entorno, otros tokens", nd.ui.tokens.canvas !== nl.ui.tokens.canvas && nd.ui.css["--canvas"] === "#1e1e1e" && nl.ui.css["--canvas"] === "#ffffff");
  const nNone = resolveTheme(themes, mods, cfg({ modo: "nativo" }), { vscodeDark: false });
  eq("nativo sin variables del IDE usa la variante del tema (sin romperse)", [nNone.variant, nNone.ui.tokens.canvas], ["claro", "#f4f0e9"]);
  eq("nativo: alto contraste del IDE manda sobre cualquier modo", resolveTheme(themes, mods, cfg({ modo: "claro" }), { highContrast: true, vscodeDark: true, vscode: VS_DARK }).ui.tokens.canvas, "#1e1e1e");
  eq("nativo: un color con transparencia se compone sobre el fondo del editor", nativeBase({ "--vscode-editor-background": "#000000", "--vscode-editor-foreground": "#ffffff80" }, true).ink, "#808080");
  eq("nativo: lo que el IDE no define no se toca", Object.keys(nativeBase({ "--vscode-editor-background": "#101010" }, true)), ["canvas"]);
  const neonNat = resolveTheme(themes, mods, cfg({ tema: "neon-nocturno", modo: "nativo" }), { vscodeDark: true, vscode: VS_DARK });
  ok("nativo sobre otro tema: colores del IDE pero la forma (tipografía, esquinas) es la del tema", neonNat.ui.tokens.canvas === "#1e1e1e" && neonNat.ui.css["--rk"] === "0.25" && /Cascadia/.test(neonNat.ui.css["--mono"]));
  const only: ThemeDef = { schema: "pradera.theme/1", id: "solo-oscuro", nombre: "Solo oscuro", modos: ["oscuro"] };
  const rOnly = resolveTheme([...themes, only], mods, cfg({ tema: "solo-oscuro", modo: "claro" }));
  eq("un tema sin variante clara muestra la oscura y avisa", [rOnly.variant, rOnly.warnings.some(w => /no tiene variante claro/.test(w))], ["oscuro", true]);

  console.log("temas: contraste de texto medido (mínimo 4,5:1)");
  eq("contraste WCAG: negro sobre blanco = 21", Math.round(contrast("#000000", "#ffffff")), 21);
  ok("contraste: un gris claro sobre blanco no llega y ensureContrast lo oscurece hasta 4,5", contrast("#bbbbbb", "#ffffff") < 3 && contrast(ensureContrast("#bbbbbb", ["#ffffff"]), "#ffffff") >= 4.5);
  ok("pickText elige oscuro sobre amarillo y claro sobre azul marino", pickText("#ffe066") !== "#ffffff" && pickText("#10204a") === "#ffffff");
  const malos = { ...explicit, ink: "#c0c0c0", mute: "#d0d0d0", bad: "#ffaaaa" };
  ok("fixContrast corrige textos que no llegan", auditUi(malos).length > 3 && auditUi(fixContrast(malos)).length === 0, JSON.stringify(auditUi(malos).slice(0, 2)));
  const cases: Array<[string, Partial<ThemeConfig>, Parameters<typeof resolveTheme>[3]]> = [];
  for (const t of themes) for (const modo of ["claro", "oscuro"] as const) for (const e of ["ninguna", ...SEASONS]) cases.push([`${t.id} ${modo} ${e}`, { tema: t.id, modo, estacion: e }, {}]);
  for (const t of themes) { cases.push([`${t.id} nativo(IDE oscuro)`, { tema: t.id, modo: "nativo" }, { vscodeDark: true, vscode: VS_DARK }]); cases.push([`${t.id} nativo(IDE claro)`, { tema: t.id, modo: "nativo" }, { vscodeDark: false, vscode: VS_LIGHT }]); }
  let worst = 99, worstName = "", failures: string[] = [];
  for (const [name, c, env] of cases) {
    const r = resolveTheme(themes, mods, c, env), a = auditUi(r.ui.tokens);
    if (a.length) failures.push(`${name}: ${JSON.stringify(a[0])}`);
    for (const k of ["ink", "mute", "vioInk", "okInk", "bad", "warnInk", "accInk"]) { const w = Math.min(...["surface", "solid", "canvas"].map(b => contrast(r.ui.tokens[k], r.ui.tokens[b]))); if (w < worst) { worst = w; worstName = `${name} ${k}`; } }
  }
  ok(`${cases.length} combinaciones tema × modo × estación (y nativo) cumplen 4,5:1 en todos los pares de texto`, failures.length === 0, failures.slice(0, 3).join(" | "));
  ok(`el peor contraste de texto medido sobre los fondos de la interfaz es ≥ 4,5 (${worst.toFixed(2)} en ${worstName})`, worst >= 4.5);
  ok("el texto sobre el botón de acento se lee en todas las variantes", cases.every(([, c, env]) => { const r = resolveTheme(themes, mods, c, env).ui.tokens; return contrast(r.onAcc, r.acc) >= 4.5 && contrast(r.onAcc, r.accHover) >= 4.5; }));

  console.log("temas: estaciones (modificador combinable)");
  eq("«otoño» con tilde y «OTONO» son la misma estación", [normSeason("otoño"), normSeason(" OTONO ")], ["otono", "otono"]);
  const plain = resolveTheme(themes, mods, cfg({ tema: "anime", estacion: "ninguna" }));
  const oto = resolveTheme(themes, mods, cfg({ tema: "anime", estacion: "otoño" }));
  eq("otoño: se aplica y sin avisos", [oto.season, oto.warnings], ["otono", []]);
  ok("otoño recolorea hojas y pasto, tiñe el cielo y trae hojas", oto.world.recolor.some(r => r.match === "leaf_*") && oto.world.day.sky.top !== plain.world.day.sky.top && oto.world.particles.kind === "hojas" && oto.world.particles.count > 0);
  const inv = resolveTheme(themes, mods, cfg({ tema: "anime", estacion: "invierno" }));
  eq("invierno trae nieve y blanquea el pasto", [inv.world.particles.kind, inv.world.recolor.find(r => r.match === "grass*")?.color], ["nieve", "#eef5fb"]);
  eq("primavera trae pétalos; verano, motas", [resolveTheme(themes, mods, cfg({ estacion: "primavera" })).world.particles.kind, resolveTheme(themes, mods, cfg({ estacion: "verano" })).world.particles.kind], ["petalos", "motas"]);
  const neonO = resolveTheme(themes, mods, cfg({ tema: "neon-nocturno", modo: "oscuro", estacion: "otoño" }));
  const neonP = resolveTheme(themes, mods, cfg({ tema: "neon-nocturno", modo: "oscuro" }));
  ok("la estación se SUMA al tema: las reglas del tema van primero y las de la estación después", neonO.world.recolor.length === neonP.world.recolor.length + 5 && JSON.stringify(neonO.world.recolor.slice(0, neonP.world.recolor.length)) === JSON.stringify(neonP.world.recolor) && neonO.world.recolor.at(-1)!.match === "water");
  ok("una estación sobre el neón conserva su brillo y su contorno claro", neonO.world.post.length === 1 && neonO.world.outline.color === "#8ffff0" && neonO.world.emissive.length === neonP.world.emissive.length);
  const uw = resolveTheme(themes, mods, cfg({ estacion: "cuaresma" }));
  eq("una estación desconocida avisa y se muestra sin estación", [uw.season, uw.warnings.some(w => /cuaresma/.test(w))], ["ninguna", true]);
  let geomOk = true, caps = true;
  for (const t of themes) for (const m of mods) { const r = resolveTheme(themes, mods, { tema: t.id, estacion: m.id }), p = resolveTheme(themes, mods, { tema: t.id }); if (JSON.stringify(Object.keys(r.world).sort()) !== JSON.stringify(Object.keys(p.world).sort()) || r.world.ramp.join() !== p.world.ramp.join() || r.world.outline.mode !== p.world.outline.mode) geomOk = false; if (r.world.particles.count > MAX_PARTICLES) caps = false; }
  ok("ninguna estación cambia la forma del mundo (mismas claves, rampa y contorno) ni pasa de 300 partículas", geomOk && caps);
  ok("los modificadores solo hablan de color, cielo/luz y partículas (validación estricta)", mods.every(m => validateMod(m).ok) && mods.every(m => Object.keys(m.world ?? {}).every(k => ["tint", "recolor", "emissive", "particles"].includes(k))));
  ok("pétalos, hojas y nieve usan como mucho 300 puntos y colores válidos", mods.every(m => (m.world?.particles?.count ?? 0) <= 300 && (m.world?.particles?.colors ?? []).every(c => !!parseColor(c))));
  eq("recoloreo por nombre de material: comodín y sin distinguir mayúsculas", [matchMaterial("grass*", "grass"), matchMaterial("grass*", "GRASS_dark"), matchMaterial("grass*", "xgrass"), matchMaterial("leaf_*", "leaf_c"), matchMaterial("water", "water"), matchMaterial("water", "water_can")], [true, true, false, true, true, false]);
  eq("recolorFor devuelve las reglas que calzan, en orden", recolorFor("grass_dark", [{ match: "grass*", color: "#111111" }, { match: "leaf_*", color: "#222222" }, { match: "grass_dark", color: "#333333", k: 0.5 }]).map(r => r.color), ["#111111", "#333333"]);
  eq("mix y parseColor", [mix("#000000", "#ffffff", 0.5), parseColor("rgba(10, 20, 30, .5)")?.a, parseColor("nada")], ["#808080", 0.5, null]);
  const glb = path.join(root, "media", "models"), vsix = path.join(root, "pradera-0.11.0.vsix");
  if (await exists(vsix)) {
    const zip = await JSZip.loadAsync(await fs.readFile(vsix));
    const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
    const same: string[] = [];
    for (const f of await fs.readdir(glb)) { const old = zip.file(`extension/media/models/${f}`); if (old) same.push(sha(await old.async("nodebuffer")) === sha(await fs.readFile(path.join(glb, f))) ? "=" : f); }
    ok("los modelos GLB son byte a byte los de la 0.11.0 (las estaciones no los tocan)", same.length >= 4 && same.every(x => x === "="), same.join(","));
  } else console.log("  omitida   comparar los GLB con la 0.11.0: no está pradera-0.11.0.vsix");

  console.log("temas: neón (bots sólidos), pixel-art y plastilina");
  const neonW = resolveTheme(themes, mods, cfg({ tema: "neon-nocturno", modo: "oscuro" })).world, animeW = resolveTheme(themes, mods, cfg({ tema: "anime" })).world;
  ok("neón: los bots se dibujan después del brillo, con cuerpo propio (fill), piso para los casi negros y contorno propio", neonW.actors.overPost === true && neonW.actors.fill >= 0.3 && !!neonW.actors.floor && neonW.actors.floor.k > 0 && !!neonW.actors.outline && neonW.post.length === 1);
  eq("anime no cambia: sin autoiluminación, sin brillo, sin pixelado, rampa dura y sombra de siempre", [animeW.actors.fill, animeW.actors.overPost, animeW.post.length, animeW.render.pixel, animeW.rampSmooth, animeW.shadow.soft], [0, false, 0, 0, false, 0]);
  const pxT = themes.find(t => t.id === "pixel-art")!, clT = themes.find(t => t.id === "plastilina")!;
  ok("pixel-art y plastilina son un JSON cada uno, validan y heredan de anime", [pxT, clT].every(t => validateTheme(t).ok && t.extends === "anime" && t.modos?.length === 2));
  const px = resolveTheme(themes, mods, cfg({ tema: "pixel-art", modo: "claro" })), cl = resolveTheme(themes, mods, cfg({ tema: "plastilina", modo: "claro" }));
  ok("pixel-art: render a baja resolución con paleta cerrada de hasta 32 colores válidos y tramado", px.world.render.pixel >= 2 && px.world.render.palette.length > 8 && px.world.render.palette.length <= MAX_PALETTE && px.world.render.palette.every(c => !!parseColor(c)) && px.world.render.dither > 0, JSON.stringify(px.world.render.pixel));
  ok("pixel-art: interfaz 8-bit (esquinas rectas, sombra dura, título en tipografía propia) con fuentes del sistema", px.ui.skin === "pixel" && px.ui.pixelFont && px.ui.css["--rk"] === "0" && px.ui.css["--pill"] === "0px" && px.ui.css["--blur"] === "0px" && !/url\(/i.test(JSON.stringify(px.ui.css)) && /^4px 4px 0 0/.test(px.ui.css["--shadow"]));
  ok("pixel-art: ninguna fuente de terceros (solo nombres de fuentes del sistema, sin @font-face ni url)", ["--font", "--display", "--mono"].every(k => /monospace/.test(px.ui.css[k]) && !/url|@font-face/i.test(px.ui.css[k])));
  ok("pixel-art trae la paleta de la escena de video camara-pixel con los nombres de PV.PALETTES", Object.keys(px.video.paleta ?? {}).length >= 12 && validateTheme(pxT).ok);
  ok("plastilina: sombreado continuo y mate, sombra blanda, contorno casi invisible y pasteles saturados", cl.world.rampSmooth === true && cl.world.shadow.soft > 0 && cl.world.shadow.intensity < 1 && cl.world.outline.scale <= 0.5 && cl.world.render.pixel === 0 && cl.world.post.length === 0 && cl.world.recolor.length >= 8);
  ok("plastilina: interfaz clay (esquinas muy redondas, sombra doble con relieve) en claro y oscuro", cl.ui.skin === "clay" && Number(cl.ui.css["--rk"]) > 1.2 && /inset/.test(cl.ui.css["--shadow"]) && resolveTheme(themes, mods, cfg({ tema: "plastilina", modo: "oscuro" })).variant === "oscuro");
  ok("ambos temas se combinan con las cuatro estaciones y con claro, oscuro y nativo sin avisos", ["pixel-art", "plastilina"].every(id => SEASONS.every(e => ["claro", "oscuro"].every(m => resolveTheme(themes, mods, cfg({ tema: id, modo: m as never, estacion: e })).warnings.length === 0)) && [true, false].every(d => resolveTheme(themes, mods, cfg({ tema: id, modo: "nativo" }), { vscodeDark: d, vscode: d ? VS_DARK : VS_LIGHT }).warnings.length === 0)));
  ok("una estación sobre pixel-art conserva su pixelado y su paleta; sobre plastilina, sus sombras blandas", (() => { const a = resolveTheme(themes, mods, cfg({ tema: "pixel-art", estacion: "invierno" })).world, b = resolveTheme(themes, mods, cfg({ tema: "plastilina", estacion: "otoño" })).world; return a.render.pixel === px.world.render.pixel && a.render.palette.join() === px.world.render.palette.join() && b.shadow.soft === cl.world.shadow.soft && b.rampSmooth; })());
  const badT = (mut: (t: Record<string, any>) => void) => { const t = clone(pxT) as unknown as Record<string, any>; mut(t); return validateTheme(t).errors.join(" | "); };
  ok("rechaza pixel 1, pixel 9 y pixel decimal", /world\.render\.pixel/.test(badT(t => { t.world.render.pixel = 1; })) && /world\.render\.pixel/.test(badT(t => { t.world.render.pixel = 9; })) && /world\.render\.pixel/.test(badT(t => { t.world.render.pixel = 3.5; })));
  ok("rechaza una paleta con más de 32 colores o con un color inválido", /world\.render\.palette/.test(badT(t => { t.world.render.palette = Array.from({ length: 33 }, () => "#000000"); })) && /world\.render\.palette/.test(badT(t => { t.world.render.palette = ["#000000", "rojo"]; })));
  ok("rechaza una piel desconocida, un fill fuera de rango, una sombra absurda y un nombre de paleta de video ajeno", /ui\.skin/.test(badT(t => { t.ui.skin = "metal"; })) && /actors\.fill/.test(badT(t => { t.world.actors.fill = 3; })) && /shadow\.soft/.test(badT(t => { t.world.shadow = { soft: 99 }; })) && /video\.paleta\.cielo/.test(badT(t => { t.video.paleta.cielo = "#fff"; })));
  ok("rechaza un contorno de bots mal formado y un piso sin color", /actors\.outline/.test(badT(t => { t.world.actors.outline = { color: "x", scale: 1 }; })) && /actors\.floor/.test(badT(t => { t.world.actors.floor = { color: "#fff" }; })));
  ok("pixel-art: texto de la interfaz medido a 4,5:1 en claro y oscuro (las etiquetas no se pixelan: son HTML)", ["claro", "oscuro"].every(m => auditUi(resolveTheme(themes, mods, cfg({ tema: "pixel-art", modo: m as never })).ui.tokens).length === 0));
  ok("plastilina: texto de la interfaz medido a 4,5:1 en claro y oscuro (pastel sobre pastel no falla)", ["claro", "oscuro"].every(m => auditUi(resolveTheme(themes, mods, cfg({ tema: "plastilina", modo: m as never })).ui.tokens).length === 0));
  const css0 = await fs.readFile(path.join(root, "media", "webview.css"), "utf8"), main0 = await fs.readFile(path.join(root, "webview", "theme-ui.ts"), "utf8");
  ok("la interfaz tiene las dos pieles (pixel y clay) y el título pixelado reutilizable", /data-skin="pixel"/.test(css0) && /data-skin="clay"/.test(css0) && /data-pxfont/.test(css0) && /dataset\.skin/.test(main0));

  console.log("temas: motor pixel (paleta cerrada y tramado) — entrada → salida");
  const pal = paletteRgb(["#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "nada"]);
  eq("paletteRgb salta lo inválido", pal.length, 5);
  eq("nearestIndex: el rojo puro cae en el rojo, el gris oscuro en el negro, el gris claro en el blanco", [nearestIndex([250, 10, 10], pal), nearestIndex([40, 40, 40], pal), nearestIndex([220, 220, 220], pal)], [2, 0, 1]);
  eq("quantize sin tramado: todo píxel sale con un color EXACTO de la paleta", quantize([130, 126, 129], pal.slice(0, 2)).join(), pal[1].join());
  let onlyPalette = true; for (let i = 0; i < 400; i++) { const c: [number, number, number] = [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256]; const q = quantize(c, pal, 0.6, i % 17, (i * 3) % 11); if (!pal.some(p => p.join() === q.join())) onlyPalette = false; }
  ok("con tramado también: la salida siempre pertenece a la paleta cerrada", onlyPalette);
  const bw = pal.slice(0, 2); let whites = 0; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (quantize([128, 128, 128], bw, 1, x, y)[0] === 255) whites++;
  ok("el tramado reparte un gris medio entre blanco y negro (mitad y mitad en cada bloque de 4×4)", whites === 8, String(whites));
  ok("la matriz de tramado 4×4 usa 16 valores distintos entre −0,5 y 0,5", new Set(Array.from({ length: 16 }, (_, i) => bayer4(i % 4, Math.floor(i / 4)))).size === 16 && Math.abs(bayer4(0, 0)) <= 0.5);
  eq("paleta vacía: no cambia el color", quantize([12, 34, 56], []).join(), "12,34,56");
  eq("rampa suave: interpola 150→255 en 5 pasos con extremos exactos y sube sin saltos", [smoothRamp([0, 100], 5), smoothRamp([150, 215, 255], 3), smoothRamp([200], 2)], [[0, 25, 50, 75, 100], [150, 215, 255], [200, 200]]);
  eq("resolución baja: 1400×900 con píxel de 4 → 350×225; nunca 0", [lowRes(1400, 900, 4), lowRes(2, 2, 8)], [{ w: 350, h: 225 }, { w: 1, h: 1 }]);
  const palSane = px.world.render.palette.length === new Set(px.world.render.palette.map(c => c.toLowerCase())).size;
  ok("la paleta de pixel-art no repite colores", palSane);

  console.log("temas: tipografía de píxeles propia");
  const gk = Object.keys(GLYPHS);
  ok("todos los glifos son 7 filas de 5 casillas con solo # y .", gk.every(k => { const r = glyphRows(k); return r.length === 7 && r.every(f => /^[#.]{5}$/.test(f)); }));
  ok("cubre el título «PRADERA», las 26 letras y los 10 dígitos", [..."PRADERA"].every(c => glyphRows(c).some(f => f.includes("#"))) && [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].every(c => c in GLYPHS));
  ok("cada letra se distingue de las demás (glifos únicos)", new Set([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].map(c => GLYPHS[c])).size === 36);
  eq("un carácter sin glifo queda en blanco (no rompe)", glyphRows("€").every(f => f === "....."), true);

  console.log("temas: etiquetas de bots que no se encimen");
  const box = (id: string, cx: number, bottom: number, depth: number, extra: Partial<ChipBox> = {}): ChipBox => ({ id, cx, bottom, w: 220, h: 62, wMini: 150, hMini: 44, depth, ...extra });
  const overlap = (a: ChipBox, pa: { dy: number; mini: boolean }, b: ChipBox, pb: { dy: number; mini: boolean }) => {
    const r = (c: ChipBox, p: { dy: number; mini: boolean }) => { const w = p.mini ? c.wMini! : c.w, h = p.mini ? c.hMini : c.h; return { l: c.cx - w / 2, r: c.cx + w / 2, t: c.bottom + p.dy - h, b: c.bottom + p.dy }; };
    const x = r(a, pa), y = r(b, pb); return x.l < y.r && y.l < x.r && x.t < y.b && y.t < x.b;
  };
  const far = layoutChips([box("a", 100, 300, 5), box("b", 700, 300, 6)]);
  eq("dos etiquetas lejanas no se tocan: sin subir y completas", [far.get("a"), far.get("b")], [{ dy: 0, mini: false }, { dy: 0, mini: false }]);
  const trio = [box("a", 400, 300, 5), box("b", 450, 320, 6), box("c", 520, 290, 7)], rt = layoutChips(trio);
  ok("tres bots juntos: ningún par de etiquetas se enciman", trio.every((x, i) => trio.slice(i + 1).every(y => !overlap(x, rt.get(x.id)!, y, rt.get(y.id)!))), JSON.stringify([...rt]));
  eq("la más cercana a la cámara se queda donde está y completa", rt.get("a"), { dy: 0, mini: false });
  eq("si compactar basta, no se sube (compactar antes que mover)", layoutChips([box("a", 400, 300, 5), box("b", 600, 300, 6)]).get("b"), { dy: 0, mini: true });
  const cap = layoutChips([box("a", 400, 300, 5), box("b", 410, 310, 6)]);
  ok("las que se suben lo hacen hacia arriba (dy negativo) y la compacta se prefiere", cap.get("b")!.dy < 0 && cap.get("b")!.mini);
  const many = Array.from({ length: 5 }, (_, i) => box("b" + i, 400 + i * 12, 300 + i * 6, i + 1));
  const rm = layoutChips(many);
  ok("cinco bots apilados: sin encimarse y todas suben (máximo de etiquetas del mundo)", many.every((x, i) => many.slice(i + 1).every(y => !overlap(x, rm.get(x.id)!, y, rm.get(y.id)!))));
  eq("determinista: mismo orden de entrada o inverso da lo mismo", JSON.stringify([...layoutChips(many)].sort()), JSON.stringify([...layoutChips([...many].reverse())].sort()));
  const hy0 = layoutChips([box("a", 400, 300, 5), box("b", 630, 300, 6)]).get("b")!, hy1 = layoutChips([box("a", 400, 300, 5), box("b", 630, 300, 6, { wasMini: true })]).get("b")!;
  ok("histéresis: apenas cabe completa → completa; si ya estaba compacta → sigue compacta (no parpadea)", !hy0.mini && hy0.dy === 0 && hy1.mini && hy1.dy === 0, JSON.stringify([hy0, hy1]));
  eq("sin etiquetas, sin trabajo", layoutChips([]).size, 0);

  console.log("temas: video camara-pixel con la paleta del tema");
  const pxPal = px.video.paleta!;
  eq("withThemePalette: solo actúa sobre camara-pixel", [withThemePalette({ a: 1 }, "terminal", pxPal), (withThemePalette({ a: 1 }, "camara-pixel", pxPal) as { paleta: unknown }).paleta], [{ a: 1 }, pxPal]);
  eq("el flujo manda: un nombre de paleta del flujo gana entero; un objeto se completa con el del tema", [(withThemePalette({ paleta: "noche" }, "camara-pixel", pxPal) as { paleta: unknown }).paleta, (withThemePalette({ paleta: { sun: "#123456" } }, "camara-pixel", pxPal) as { paleta: Record<string, unknown> }).paleta.sun, (withThemePalette({ paleta: { sun: "#123456" } }, "camara-pixel", pxPal) as { paleta: Record<string, unknown> }).paleta.sky], ["noche", "#123456", pxPal.sky]);
  eq("parámetros como texto JSON o ausentes también reciben la paleta; sin paleta de tema no se toca nada", [(withThemePalette('{"titulo":"x"}', "camara-pixel", pxPal) as { paleta: unknown }).paleta, (withThemePalette(undefined, "camara-pixel", pxPal) as { paleta: unknown }).paleta, withThemePalette({ a: 1 }, "camara-pixel", undefined)], [pxPal, pxPal, { a: 1 }]);
  eq("anime no trae paleta de video (su camara-pixel sigue idéntico)", resolveTheme(themes, mods, cfg({ tema: "anime" })).video.paleta, undefined);
  const vsrc = await fs.readFile(path.join(root, "media", "video", "pradera-video.js"), "utf8");
  ok("las claves de la paleta del tema existen en PV.PALETTES de la escena", Object.keys(pxPal).every(k => new RegExp("\\b" + k + ":").test(vsrc)), Object.keys(pxPal).filter(k => !new RegExp("\\b" + k + ":").test(vsrc)).join());

  console.log("temas: el CSS usa tokens");
  const editorCss = await fs.readFile(path.join(root, "media", "editor.css"), "utf8");
  const outside = (s: string) => s.replace(/:root\{[\s\S]*?\n\}/, "");
  const lits = [...outside(css).matchAll(/#[0-9a-fA-F]{3,8}\b/g), ...outside(editorCss).matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase());
  ok("fuera del :root solo queda el blanco de los textos sobre la escena 3D (carga, título, aviso, soltar)", lits.every(l => l === "#fff") && lits.length <= 4, [...new Set(lits)].join(","));
  const rg = [...outside(css).matchAll(/rgba?\(\s*\d/g), ...outside(editorCss).matchAll(/rgba?\(\s*\d/g)];
  ok("no quedan colores rgba() sueltos salvo el aviso nocturno", rg.length <= 1, String(rg.length));
  ok("las esquinas y el desenfoque salen del tema", /calc\(\d+px \* var\(--rk\)\)/.test(css) && !/border-radius:\d+px/.test(outside(css) + outside(editorCss)) && !/blur\(\d+px\)/.test(css));

  console.log("temas: ajustes del paquete");
  const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8")).contributes.configuration.properties;
  eq("pradera.tema ofrece exactamente los temas que hay", [...pkg["pradera.tema"].enum].sort(), themes.map(t => t.id).sort());
  eq("pradera.modo: claro, oscuro y nativo; por defecto claro (anime como siempre)", [pkg["pradera.modo"].enum, pkg["pradera.modo"].default, pkg["pradera.tema"].default], [["claro", "oscuro", "nativo"], "claro", "anime"]);
  eq("pradera.estacion ofrece ninguna y las cuatro estaciones", pkg["pradera.estacion"].enum.map((s: string) => normSeason(s)).sort(), ["invierno", "ninguna", "otono", "primavera", "verano"].sort());

  console.log("temas: colores de video con respaldo en el tema");
  const neon = themes.find(t => t.id === "neon-nocturno")!;
  const animeColors = resolveTheme(themes, mods, cfg({ tema: "anime" })).video.colores, neonColors = resolveTheme(themes, mods, cfg({ tema: "neon-nocturno" })).video.colores;
  eq("el tema neón trae sus colores de video", neonColors, neon.video!.colores);
  const sceneSrc = await fs.readFile(path.join(root, "media", "video", "escenas", "texto-cinetico.html"), "utf8");
  ok("los colores del tema anime son exactamente los que las escenas ya usaban por defecto (los videos de siempre no cambian)", [animeColors.fondo, animeColors.texto, animeColors.acento, animeColors.tenue].every(c => sceneSrc.includes(`"${c}"`)), JSON.stringify(animeColors));
  eq("sin colores en el flujo: se usan los del tema", (withThemeColors({ lineas: ["a"] }, neonColors) as { colores: unknown }).colores, neonColors);
  eq("el flujo manda: lo que fija gana y lo que falta sale del tema", (withThemeColors({ colores: { fondo: "#112233" } }, neonColors) as { colores: unknown }).colores, { ...neonColors, fondo: "#112233" });
  eq("parámetros como texto JSON también reciben el respaldo", (withThemeColors('{"lineas":["a"]}', neonColors) as { lineas: string[]; colores: unknown }).colores, neonColors);
  eq("parámetros vacíos o ausentes reciben el respaldo", [(withThemeColors(undefined, neonColors) as { colores: unknown }).colores, (withThemeColors("", neonColors) as { colores: unknown }).colores], [neonColors, neonColors]);
  eq("sin tema (o con parámetros que no son un objeto) no toca nada", [withThemeColors({ a: 1 }, undefined), withThemeColors("esto no es json", neonColors), withThemeColors([1, 2], neonColors)], [{ a: 1 }, "esto no es json", [1, 2]]);
  ok("un valor vacío en el flujo no pisa el color del tema", (withThemeColors({ colores: { fondo: "", texto: null } }, neonColors) as { colores: Record<string, string> }).colores.fondo === neonColors.fondo);
  ok("la escena «terminal» está registrada y existe", (VIDEO_SCENES as readonly string[]).includes("terminal") && await exists(path.join(root, "media", "video", "escenas", "terminal.html")));
  ok("la tarjeta de video ofrece la escena terminal", JSON.stringify(CARDS.find(c => c.kind === "video")).includes("terminal"));
  const ex = JSON.parse(await fs.readFile(path.join(root, "templates", "video-terminal.flow.json"), "utf8")) as FlowTemplate;
  eq("la plantilla de ejemplo «Bot en la terminal → video» valida y usa la escena terminal", [validateFlow(ex), (ex.steps.find(s => s.kind === "video") as { scene: string }).scene], [null, "terminal"]);

  const exe = findBrowser();
  if (!exe) { console.log("  omitidas  video con colores del tema: no hay Chrome ni Edge en este equipo"); return; }
  const vdir = path.join(tmp, "temas-video"); await fs.mkdir(vdir, { recursive: true });
  const small = { width: 216, height: 384, fps: 5, seconds: 2 };
  const pxVid = resolveTheme(themes, mods, cfg({ tema: "pixel-art" })).video;
  const cp1 = await renderVideoDetailed({ scene: "camara-pixel", out: path.join(vdir, "cp-tema.mp4"), ...small, params: withThemePalette({}, "camara-pixel", pxVid.paleta) }), cp2 = await renderVideoDetailed({ scene: "camara-pixel", out: path.join(vdir, "cp-tema2.mp4"), ...small, params: withThemePalette({}, "camara-pixel", pxVid.paleta) }), cp0 = await renderVideoDetailed({ scene: "camara-pixel", out: path.join(vdir, "cp-base.mp4"), ...small, params: {} });
  ok("camara-pixel rinde con la paleta del tema pixel-art, es determinista y se ve distinto a la paleta de siempre", cp1.bytes > 500 && JSON.stringify(cp1.hashes) === JSON.stringify(cp2.hashes) && JSON.stringify(cp1.hashes) !== JSON.stringify(cp0.hashes), JSON.stringify(cp1.hashes));
  const lines = ["$ pradera correr facturas", "Leyendo la carpeta…", "Encontré *12* PDF", "+ 12 facturas anotadas"];
  const h = async (name: string, params: unknown) => { const r = await renderVideoDetailed({ scene: "terminal", out: path.join(vdir, name + ".mp4"), ...small, params }); return r; };
  const t1 = await h("t1", withThemeColors({ lineas: lines }, animeColors)), t1b = await h("t1b", withThemeColors({ lineas: lines }, animeColors)), t2 = await h("t2", withThemeColors({ lineas: lines }, neonColors));
  ok("la escena terminal rinde un MP4 con audio de efectos y es determinista (mismos parámetros = mismos píxeles)", t1.bytes > 500 && t1.mode === "canvas" && JSON.stringify(t1.hashes) === JSON.stringify(t1b.hashes), JSON.stringify(t1.hashes));
  ok("la escena terminal cambia con los colores del tema", JSON.stringify(t1.hashes) !== JSON.stringify(t2.hashes));
  const withAudio = await renderVideoDetailed({ scene: "terminal", out: path.join(vdir, "t-audio.mp4"), ...small, params: { lineas: lines }, audio: { scene: true } });
  ok("la escena terminal declara su sonido (tic al teclear, pop en la salida) y queda en el MP4", !!withAudio.audio && withAudio.audio.sfx > 4, JSON.stringify(withAudio.audio?.sfx));
  const long = await renderVideoDetailed({ scene: "terminal", out: path.join(vdir, "t-largo.mp4"), ...small, seconds: 2, params: { lineas: Array.from({ length: 40 }, (_, i) => `$ comando número ${i + 1} con argumentos largos que obligan a partir la línea`) } });
  ok("la escena terminal aguanta 40 líneas largas (se desplaza) sin error", long.bytes > 500);

  // el flujo de punta a punta: la tarjeta «video» sin `colores` recibe los del tema activo
  const scene = (needs: string) => `<!doctype html><html><body><canvas id=stage></canvas><script>var c=(window.PRADERA_PARAMS||{}).colores||{};if(${needs})throw new Error("colores inesperados: "+JSON.stringify(c));window.pradera={duration:0.4,frame:function(){var g=document.getElementById("stage").getContext("2d");g.fillStyle=c.fondo;g.fillRect(0,0,160,284)}};</script></body></html>`;
  const sceneNeon = path.join(vdir, "exige-neon.html"), sceneMix = path.join(vdir, "exige-mezcla.html");
  await fs.writeFile(sceneNeon, scene(`c.fondo!=="${neonColors.fondo}"||c.acento!=="${neonColors.acento}"`));
  await fs.writeFile(sceneMix, scene(`c.fondo!=="#112233"||c.texto!=="${neonColors.texto}"`));
  const run = async (id: string, file: string, params: Record<string, unknown> | undefined, videoColors: (() => typeof neonColors | undefined) | undefined) => {
    const tpl: FlowTemplate = { schema: "pradera.flow/1", id, name: id, version: 1, steps: [
      { id: "t", kind: "trigger", title: "a mano", trigger: "manual" },
      { id: "s1", kind: "video", title: "video", scene: "archivo", file, ...(params ? { params } : {}), seconds: 0.4, fps: 5, width: 160, height: 284, path: path.join(vdir, id + ".mp4"), saveAs: "video" },
    ] as never };
    const bots: Bot[] = [{ schema: "pradera.bot/1", id: "b" + id, name: "Cine", kind: "robot", model: { file: "robot.glb", anims: [] }, engine: "claude", vars: {}, template: { id, version: 1 } }];
    const store = { get bots() { return bots; }, bot: (i: string) => bots.find(x => x.id === i), template: () => tpl, onChange: new EventEmitter<void>().event, plainVars: () => ({}), resolveVars: async () => ({}), setLastRun: async () => {}, addRun: async () => {}, secretValues: () => [] };
    const runner = new FlowRunner(store as never, {} as never, { appendLine: () => {}, append: () => {}, show: () => {} } as never, path.join(tmp, "storage"), undefined, undefined, { videoColors });
    const fin = new Promise<RunEvent>(res => { const d = runner.onEvent(ev => { if (ev.type === "run:end") { d.dispose(); res(ev); } }); });
    await runner.run("b" + id, { type: "manual" }); const end = await fin; runner.dispose();
    return end as Extract<RunEvent, { type: "run:end" }>;
  };
  const e1 = await run("con-tema", sceneNeon, undefined, () => neonColors);
  ok("el motor le pasa a la escena los colores del tema activo cuando el flujo no define `colores`", e1.ok === true, e1.error);
  const e2 = await run("sin-tema", sceneNeon, undefined, undefined);
  ok("sin tema activo la escena no recibe colores (control de la prueba anterior)", e2.ok === false && /colores inesperados/.test(e2.error ?? ""), e2.error);
  const e3 = await run("mezcla", sceneMix, { colores: { fondo: "#112233" } }, () => neonColors);
  ok("lo que el flujo fija manda y lo demás sale del tema", e3.ok === true, e3.error);
  shown.length = 0;
}
