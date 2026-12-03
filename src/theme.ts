/**
 * Temas de Pradera: UN archivo JSON por tema (media/themes/<id>.json) + modificadores combinables (media/themes/mods/<id>.json: las estaciones).
 * Archivo PURO (sin vscode ni fs): lo usan el host (video y ajustes), el webview (mundo, interfaz y editor) y las pruebas.
 *
 *   tema (estilo) × modo (claro | oscuro | nativo) × estación (ninguna | primavera | verano | otoño | invierno)
 *
 * - Validación: `validateTheme` / `validateMod` dicen qué campo está mal; un tema inválido cae al tema por defecto con aviso.
 * - Herencia: `extends` hereda de otro tema; todo tema hereda además del tema «anime» incorporado, así que nunca queda un campo sin valor.
 * - Interfaz: el tema da unos pocos colores de base por variante y el resto se DERIVA (`deriveUi`); el contraste de texto se mide
 *   (`auditUi`) y se corrige (`fixContrast`) hasta llegar a 4,5:1.
 * - Modo «nativo»: los colores salen de las variables `--vscode-*` que el IDE pone en el webview (ver `nativeBase`).
 */
import type { ThemeDef, ThemeModDef, ThemeConfig, ThemeMode, ThemeVariant, ThemeWorld, ThemePalette, ThemeTint, ResolvedTheme, UiTokens, VideoColors, ThemeRecolor } from "./types";
import animeJson from "../media/themes/anime.json";

/** El tema por defecto viaja dentro del programa: si falla la lectura de los archivos, la pradera sigue viéndose como siempre. */
export const BUILTIN_THEME = animeJson as unknown as ThemeDef;
export const DEFAULT_THEME_ID = "anime";
export const SEASONS = ["primavera", "verano", "otono", "invierno"] as const;
export const MIN_CONTRAST = 4.5;
export const MAX_PARTICLES = 300;
export const MAX_PALETTE = 32;
export const SKINS = ["plain", "pixel", "clay"] as const;
/** Nombres de la paleta de la escena de video «camara-pixel» (PV.PALETTES): los valores son un color o una lista de colores. */
export const VIDEO_PALETTE_KEYS = ["sky", "sun", "sun2", "star", "far", "mid", "near", "water", "grass", "dark", "wood", "roof", "light", "accent", "ink", "rec"];

// ---------------------------------------------------------------- color
export interface RGBA { r: number; g: number; b: number; a: number }
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export function parseColor(s: unknown): RGBA | null {
  if (typeof s !== "string") return null;
  const t = s.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(t);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(t);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    if (p.length < 3 || p.length > 4) return null;
    const ch = (x: string) => (x.endsWith("%") ? (parseFloat(x) / 100) * 255 : parseFloat(x));
    const [r, g, b] = [ch(p[0]), ch(p[1]), ch(p[2])];
    const a = p[3] === undefined ? 1 : p[3].endsWith("%") ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), a: clamp(a) };
  }
  return null;
}
const h2 = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");
export const toHex = (c: RGBA) => `#${h2(c.r)}${h2(c.g)}${h2(c.b)}`;
const need = (s: string): RGBA => parseColor(s) ?? { r: 0, g: 0, b: 0, a: 1 };
/** Mezcla `a` hacia `b` en la proporción `t` (0 = a, 1 = b). */
export function mix(a: string, b: string, t: number): string {
  const x = need(a), y = need(b);
  return toHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t, a: 1 });
}
export const rgbTriplet = (c: string) => { const x = need(c); return `${Math.round(x.r)},${Math.round(x.g)},${Math.round(x.b)}`; };
export const withAlpha = (c: string, a: number) => `rgba(${rgbTriplet(c)},${a})`;
/** Pone un color con transparencia sobre un fondo opaco. */
export function over(fg: string, bg: string): string {
  const f = need(fg), b = need(bg);
  return toHex({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
}
export function luminance(c: string): number {
  const x = need(c), f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(x.r) + 0.7152 * f(x.g) + 0.0722 * f(x.b);
}
/** Contraste WCAG 2.x entre dos colores (el de primer plano con transparencia se compone sobre el fondo). */
export function contrast(fg: string, bg: string): number {
  const b = over(bg, "#ffffff"), f = over(fg, b);
  const l1 = luminance(f), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
/** Acerca `fg` a blanco o a negro (lo que más contraste dé contra el fondo) hasta llegar al mínimo; si ya cumple, lo deja igual. */
export function ensureContrast(fg: string, bgs: string[], min = MIN_CONTRAST): string {
  const worst = (c: string) => Math.min(...bgs.map(b => contrast(c, b)));
  if (worst(fg) >= min) return fg;
  const avg = bgs.reduce((s, b) => s + luminance(over(b, "#ffffff")), 0) / bgs.length;
  const target = (1.05 / (avg + 0.05)) > (avg + 0.05) / 0.05 ? "#ffffff" : "#000000";
  for (let t = 0.04; t <= 1.0001; t += 0.04) { const c = mix(fg, target, Math.min(1, t)); if (worst(c) >= min) return c; }
  return target;
}
/** Texto legible sobre `bg`: el candidato con más contraste (oscuro o claro). */
export function pickText(bgs: string | string[], dark = "#14102a", light = "#ffffff"): string {
  const list = Array.isArray(bgs) ? bgs : [bgs];
  const score = (c: string) => Math.min(...list.map(b => contrast(c, b)));
  return score(dark) >= score(light) ? dark : light;
}

// ---------------------------------------------------------------- herencia
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const REPLACE = new Set(["ui.claro", "ui.oscuro"]);       // el tema hijo trae su propia tabla de colores: no se mezcla con la del padre
export function deepMerge<T>(base: T, over: unknown, path = ""): T {
  if (!isObj(base) || !isObj(over) || REPLACE.has(path)) return (over === undefined ? base : over) as T;
  const out: Obj = { ...base };
  for (const k of Object.keys(over)) out[k] = k in base ? deepMerge((base as Obj)[k], over[k], path ? `${path}.${k}` : k) : over[k];
  return out as T;
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// ---------------------------------------------------------------- tokens de la interfaz
const GROUPS = ["Trig", "Docs", "Web", "Ia", "Data", "Avisos", "Mcp", "Db", "Loop", "Kb", "Conn"] as const;
/** Tono de cada grupo de tarjetas (paleta, tarjeta, formulario). */
const GROUP_HUE: Record<string, string> = { Trig: "#b4520f", Docs: "#1c7350", Web: "#1b5a94", Ia: "#a3246b", Data: "#4c35c9", Avisos: "#8a5a00", Mcp: "#34408f", Db: "#16606f", Loop: "#6a2fc9", Kb: "#3f6b12", Conn: "#0f6b5f" };
/** Colores de marca de cada red (logos de Publicaciones). El valor es el de la marca; el token del tema lo ajusta hasta leerse a 4,5:1 sobre las superficies de ESE tema. */
const MARCAS: Record<string, string> = { Linkedin: "#0a66c2", Instagram: "#d62976", Youtube: "#ee0000", Facebook: "#1877f2" };
const RGB_KEYS = new Set(["inkRgb", "shadowRgb", "surfaceRgb", "accRgb", "vioRgb", "badRgb"]);
const NAMES = ["ink", "mute", "line", "card", "solid", "surface", "surface2", "canvas", "canvas2", "page", "loadA", "loadB", "stroke", "stroke2", "codeBg", "codeInk",
  "onInk", "onAcc", "onBad", "onFg", "acc", "accD", "accHover", "accInk", "accBg", "accSoft", "accSoftLine", "vio", "vioInk", "vioSoft", "vioSoft2", "vioLine",
  "onVio", "vioFill", "marcaLinkedin", "marcaInstagram", "marcaYoutube", "marcaFacebook",
  "lp", "lpInk", "lpInk2", "lpLine", "lpD1", "lpD2", "lpCon", "lpBg", "lpBg2", "lpMute", "lpFill0", "lpFill1", "lpFill2",
  "ok", "okInk", "okBg", "okBg2", "okLine", "bad", "badBg", "badBg2", "badLine", "warn", "warnInk", "warnBg", "warnLine", ...RGB_KEYS];
export const UI_KEYS: string[] = [...NAMES, ...GROUPS.flatMap(g => [`g${g}Bg`, `g${g}Fg`, `g${g}Line`])];
/** Los pocos colores que alcanzan para armar una variante; el resto se deriva. */
export const BASE_KEYS = ["ink", "mute", "canvas", "solid", "surface", "card", "acc", "vio", "ok", "bad", "warn", "page", "loadA", "loadB"];
const kebab = (k: string) => k.replace(/[A-Z]/g, c => "-" + c.toLowerCase());
export const cssName = (k: string) => "--" + kebab(k);

/** Fondo claro y borde de un tono, y el tono mismo ya legible como texto. */
function tone(hue: string, dark: boolean, surface: string): { bg: string; bg2: string; line: string; ink: string } {
  const bg = mix(surface, hue, dark ? 0.2 : 0.1);
  const bg2 = mix(surface, hue, dark ? 0.3 : 0.16);
  const line = mix(surface, hue, dark ? 0.55 : 0.5);
  return { bg, bg2, line, ink: ensureContrast(hue, [bg2, surface]) };
}

/** El relleno `bg` corrido hacia negro o blanco (lo contrario del texto) hasta que `text` se lea sobre él a `min`; si ya cumple, queda igual. */
function fillFor(bg: string, text: string, min = MIN_CONTRAST): string {
  if (contrast(text, bg) >= min) return bg;
  const target = luminance(text) > 0.5 ? "#000000" : "#ffffff";
  for (let t = 0.02; t <= 1.0001; t += 0.02) { const c = mix(bg, target, Math.min(1, t)); if (contrast(text, c) >= min) return c; }
  return target;
}

/** Completa una variante: lo que el tema fija a mano manda; lo demás se deriva de la base (en orden, para que lo fijado fluya a lo derivado). */
export function deriveUi(explicit: UiTokens, dark: boolean): UiTokens {
  const T: UiTokens = { ...explicit };
  const set = (k: string, f: () => string) => { if (T[k] === undefined) T[k] = f(); };
  const W = "#ffffff", K = "#000000";
  set("ink", () => (dark ? "#ece8ff" : "#2b2440"));
  set("canvas", () => (dark ? "#17132a" : "#f4f0e9"));
  set("surface", () => (dark ? mix(T.canvas, W, 0.06) : W));
  set("solid", () => (dark ? mix(T.canvas, T.surface, 0.5) : mix(T.canvas, T.surface, 0.8)));
  set("card", () => withAlpha(T.solid, 0.94));
  set("mute", () => ensureContrast(mix(T.ink, T.surface, 0.42), [T.surface, T.solid, T.canvas]));
  set("inkRgb", () => rgbTriplet(T.ink));
  set("shadowRgb", () => (dark ? "0,0,0" : rgbTriplet(T.ink)));
  set("surfaceRgb", () => rgbTriplet(T.surface));
  set("line", () => withAlpha(T.ink, dark ? 0.16 : 0.12));
  set("surface2", () => mix(T.surface, T.ink, dark ? 0.07 : 0.04));
  set("canvas2", () => mix(T.canvas, T.ink, dark ? 0.08 : 0.06));
  set("stroke", () => mix(T.surface, T.ink, dark ? 0.22 : 0.2));
  set("stroke2", () => mix(T.surface, T.ink, dark ? 0.38 : 0.32));
  set("codeBg", () => (dark ? mix(T.canvas, K, 0.35) : T.ink));
  set("codeInk", () => pickText(T.codeBg, "#14102a", "#f3effa"));
  set("onInk", () => pickText(T.ink, dark ? "#0b0816" : "#14102a", W));
  // acento (naranja en anime)
  set("acc", () => "#ff8a3d");
  set("accRgb", () => rgbTriplet(T.acc));
  const darkText = dark ? "#0b0816" : T.ink;
  set("onAcc", () => pickText(T.acc, darkText, W));
  set("accD", () => mix(T.acc, K, 0.12));
  set("accHover", () => mix(T.acc, T.onAcc === W ? K : W, 0.12));
  set("accBg", () => mix(T.surface, T.acc, dark ? 0.22 : 0.14));
  set("accSoft", () => mix(T.surface, T.acc, 0.5));
  set("accSoftLine", () => mix(T.surface, T.acc, 0.62));
  set("accInk", () => ensureContrast(dark ? mix(T.acc, W, 0.35) : mix(T.acc, K, 0.6), [T.accBg, T.surface]));
  // violeta (enfoque, selección)
  set("vio", () => "#7a5cff");
  set("vioRgb", () => rgbTriplet(T.vio));
  set("vioSoft", () => mix(T.surface, T.vio, dark ? 0.2 : 0.12));
  set("vioSoft2", () => mix(T.surface, T.vio, dark ? 0.3 : 0.2));
  set("vioLine", () => mix(T.surface, T.vio, dark ? 0.5 : 0.3));
  set("vioInk", () => ensureContrast(dark ? mix(T.vio, W, 0.3) : mix(T.vio, K, 0.35), [T.vioSoft2, T.surface, T.canvas]));
  // relleno violeta CON texto encima (pestaña activa, «publicada», «Publicadas» del modo limpio): el texto y el relleno salen del tema y se leen a 4,5:1
  set("onVio", () => pickText(T.vio, darkText, W));
  set("vioFill", () => fillFor(T.vio, T.onVio));
  // colores de marca de las redes (logos): cada tema los ajusta para que se lean sobre sus superficies
  for (const [n, hue] of Object.entries(MARCAS)) set(`marca${n}`, () => ensureContrast(hue, [T.surface, T.solid, T.canvas, T.surface2, T.vioSoft]));
  // ciclos: violeta corrido hacia el magenta
  const lpHue = () => mix(T.vio, "#b040e0", 0.35);
  set("lp", () => lpHue());
  const lt = tone(T.lp, dark, T.surface);
  set("lpInk", () => lt.ink);
  set("lpInk2", () => ensureContrast(mix(lt.ink, T.lp, 0.3), [lt.bg]));
  set("lpLine", () => lt.line);
  set("lpD1", () => mix(lt.line, T.lp, 0.3));
  set("lpD2", () => mix(lt.line, T.lp, 0.55));
  set("lpCon", () => mix(lt.line, T.lp, 0.2));
  set("lpBg", () => lt.bg);
  set("lpBg2", () => mix(T.surface, T.lp, dark ? 0.14 : 0.06));
  set("lpMute", () => ensureContrast(mix(lt.ink, T.surface, 0.3), [lt.bg]));
  set("lpFill0", () => withAlpha(mix(T.surface, T.lp, dark ? 0.3 : 0.1), 0.55));
  set("lpFill1", () => withAlpha(mix(T.surface, T.lp, dark ? 0.38 : 0.16), 0.6));
  set("lpFill2", () => withAlpha(mix(T.surface, T.lp, dark ? 0.46 : 0.22), 0.65));
  // semánticos
  set("ok", () => "#1f9d6b"); set("bad", () => "#c2410c"); set("warn", () => "#b7791f");
  set("badRgb", () => rgbTriplet(T.bad));
  const okT = tone(T.ok, dark, T.surface), badT = tone(T.bad, dark, T.surface), warnT = tone(T.warn, dark, T.surface);
  set("okInk", () => okT.ink); set("okBg", () => okT.bg); set("okBg2", () => okT.bg2); set("okLine", () => okT.line);
  set("badBg", () => badT.bg); set("badBg2", () => badT.bg2); set("badLine", () => badT.line);
  set("warnInk", () => warnT.ink); set("warnBg", () => warnT.bg); set("warnLine", () => warnT.line);
  set("onBad", () => pickText(T.bad, darkText, W));
  // grupos de tarjetas
  for (const g of GROUPS) {
    const gt = tone(GROUP_HUE[g], dark, T.surface);
    set(`g${g}Bg`, () => gt.bg); set(`g${g}Fg`, () => ensureContrast(GROUP_HUE[g], [T[`g${g}Bg`] ?? gt.bg, T.surface])); set(`g${g}Line`, () => gt.line);
  }
  set("onFg", () => pickText([T.vioInk, T.gDbFg], darkText, W));
  set("page", () => T.canvas);
  set("loadA", () => mix(T.canvas, T.vio, 0.3));
  set("loadB", () => T.canvas);
  return T;
}

/** Pares (texto → fondos donde se lee) cuyo contraste se exige. */
const PAIRS: Array<[string, string[]]> = [
  ["ink", ["surface", "solid", "canvas", "canvas2", "surface2", "vioSoft", "accBg", "badBg", "okBg", "warnBg"]],
  ["mute", ["surface", "solid", "canvas", "canvas2", "surface2"]],
  ["vioInk", ["surface", "solid", "canvas", "vioSoft", "vioSoft2", "surface2"]],
  ["accInk", ["accBg", "surface"]],
  ["okInk", ["surface", "solid", "okBg", "okBg2"]],
  ["bad", ["surface", "solid", "canvas", "badBg", "badBg2"]],
  ["warnInk", ["surface", "solid", "canvas", "warnBg"]],
  ["lpInk", ["surface", "lpBg", "lpBg2"]], ["lpInk2", ["lpBg"]], ["lpMute", ["lpBg"]],
  ["codeInk", ["codeBg"]],
  ...Object.keys(MARCAS).map((n): [string, string[]] => [`marca${n}`, ["surface", "solid", "canvas", "surface2", "vioSoft"]]),
  ...GROUPS.map((g): [string, string[]] => [`g${g}Fg`, [`g${g}Bg`, "surface"]]),
];
/** Pares donde el texto va SOBRE un color de relleno. */
const ON_PAIRS: Array<[string, string[]]> = [["onInk", ["ink"]], ["onAcc", ["acc", "accHover"]], ["onBad", ["bad"]], ["onFg", ["vioInk", "gDbFg"]], ["onVio", ["vioFill"]]];
export interface ContrastFailure { fg: string; bg: string; ratio: number }
export function auditUi(T: UiTokens, min = MIN_CONTRAST): ContrastFailure[] {
  const bad: ContrastFailure[] = [];
  for (const [fg, bgs] of [...PAIRS, ...ON_PAIRS]) for (const bg of bgs) {
    if (!T[fg] || !T[bg]) continue;
    const r = contrast(T[fg], over(T[bg], T.surface ?? "#ffffff"));
    if (r < min) bad.push({ fg, bg, ratio: Math.round(r * 100) / 100 });
  }
  return bad;
}
/** Sube el contraste de lo que no llega: primero los textos sobre sus fondos, después los textos sobre rellenos (se cambia el relleno si hace falta). */
export function fixContrast(T: UiTokens, min = MIN_CONTRAST): UiTokens {
  const out = { ...T };
  for (const [fg, bgs] of PAIRS) {
    if (!out[fg]) continue;
    const list = bgs.map(b => out[b]).filter(Boolean).map(b => over(b, out.surface ?? "#ffffff"));
    out[fg] = ensureContrast(out[fg], list, min);
  }
  for (const [fg, bgs] of ON_PAIRS) {
    if (!out[fg]) continue;
    const list = bgs.map(b => out[b]).filter(Boolean);
    const worst = (c: string) => Math.min(...list.map(b => contrast(c, b)));
    if (worst(out[fg]) >= min) continue;
    const alt = pickText(list, "#0b0816", "#ffffff");
    out[fg] = alt;
    if (fg === "onAcc" && worst(alt) < min && out.accHover) out.accHover = ensureContrast(out.accHover, [alt], min);   // el relleno de «pasar el cursor» cede; el acento de marca no
  }
  return out;
}

// ---------------------------------------------------------------- modo nativo (variables --vscode-*)
export const VSCODE_VARS = ["--vscode-editor-background", "--vscode-editor-foreground", "--vscode-foreground", "--vscode-descriptionForeground", "--vscode-sideBar-background",
  "--vscode-editorWidget-background", "--vscode-input-background", "--vscode-button-background", "--vscode-focusBorder", "--vscode-testing-iconPassed", "--vscode-charts-green",
  "--vscode-errorForeground", "--vscode-editorWarning-foreground", "--vscode-charts-yellow"];
/** Colores de base tomados del IDE. Lo que el IDE no define no se toca (queda el de la variante del tema). Los que traen transparencia se componen sobre el fondo del editor. */
export function nativeBase(vars: Record<string, string> | undefined, dark: boolean): UiTokens {
  const v = vars ?? {}, out: UiTokens = {};
  const pick = (...names: string[]) => { for (const n of names) { const c = parseColor(v[n]); if (c && v[n]?.trim()) return c; } return null; };
  const bgC = pick("--vscode-editor-background");
  const canvas = bgC ? toHex(bgC) : dark ? "#1e1e1e" : "#ffffff";
  if (bgC) out.canvas = canvas;
  const put = (k: string, ...names: string[]) => { const c = pick(...names); if (c) out[k] = c.a < 1 ? over(withAlpha(toHex(c), c.a), canvas) : toHex(c); };
  put("ink", "--vscode-editor-foreground", "--vscode-foreground");
  put("mute", "--vscode-descriptionForeground");
  put("solid", "--vscode-sideBar-background", "--vscode-editorWidget-background");
  put("surface", "--vscode-input-background", "--vscode-editorWidget-background");
  put("acc", "--vscode-button-background");
  put("vio", "--vscode-focusBorder");
  put("ok", "--vscode-testing-iconPassed", "--vscode-charts-green");
  put("bad", "--vscode-errorForeground");
  put("warn", "--vscode-editorWarning-foreground", "--vscode-charts-yellow");
  if (out.solid) out.card = withAlpha(out.solid, 0.94);
  return out;
}

/** Variables CSS que el webview pone en :root. */
export function uiToCss(T: UiTokens, ui: { radius: number; pill: number; blur: number; shadow: string; fonts: { display: string; body: string; mono: string } }): Record<string, string> {
  const css: Record<string, string> = {};
  for (const k of Object.keys(T)) css[cssName(k)] = T[k];
  css["--rk"] = String(ui.radius); css["--pill"] = `${ui.pill}px`;
  css["--blur"] = `${ui.blur}px`; css["--blur2"] = `${Math.round(ui.blur * 1.4)}px`; css["--blur3"] = `${Math.round(ui.blur * 0.8)}px`;
  css["--shadow"] = ui.shadow; css["--font"] = ui.fonts.body; css["--display"] = ui.fonts.display; css["--mono"] = ui.fonts.mono;
  return css;
}

// ---------------------------------------------------------------- validación
export interface Validation<T> { ok: boolean; errors: string[]; value?: T }
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PARTICLES = ["none", "nieve", "petalos", "hojas", "motas"];
const UNSAFE = /[;{}<>]|url\(|@import|expression\(/i;
const isColor = (v: unknown) => !!parseColor(v);
const isNum = (v: unknown, a: number, b: number) => typeof v === "number" && Number.isFinite(v) && v >= a && v <= b;

function vSky(s: unknown, p: string, e: string[]) {
  if (s === undefined) return; if (!isObj(s)) return void e.push(`${p}: debe ser un objeto`);
  for (const k of ["top", "horizon", "fog", "cloud"]) if (s[k] !== undefined && !isColor(s[k])) e.push(`${p}.${k}: color inválido (${JSON.stringify(s[k])})`);
  if (s.stars !== undefined && !isNum(s.stars, 0, 1)) e.push(`${p}.stars: debe estar entre 0 y 1`);
  if (s.clouds !== undefined && typeof s.clouds !== "boolean") e.push(`${p}.clouds: debe ser verdadero o falso`);
  for (const k of ["near", "far"]) if (s[k] !== undefined && !isNum(s[k], 1, 500)) e.push(`${p}.${k}: debe estar entre 1 y 500`);
}
function vLight(s: unknown, p: string, e: string[]) {
  if (s === undefined) return; if (!isObj(s)) return void e.push(`${p}: debe ser un objeto`);
  for (const k of ["hemiSky", "hemiGround", "sun"]) if (s[k] !== undefined && !isColor(s[k])) e.push(`${p}.${k}: color inválido (${JSON.stringify(s[k])})`);
  for (const [k, hi] of [["hemi", 4], ["sunI", 8], ["glow", 8]] as const) if (s[k] !== undefined && !isNum(s[k], 0, hi)) e.push(`${p}.${k}: debe estar entre 0 y ${hi}`);
}
function vRecolor(list: unknown, p: string, e: string[]) {
  if (list === undefined) return; if (!Array.isArray(list)) return void e.push(`${p}: debe ser una lista`);
  if (list.length > 40) e.push(`${p}: demasiadas reglas (máximo 40)`);
  list.forEach((r, i) => {
    if (!isObj(r)) return void e.push(`${p}[${i}]: debe ser un objeto`);
    if (typeof r.match !== "string" || !/^[\w*-]{1,40}$/.test(r.match)) e.push(`${p}[${i}].match: nombre de material inválido`);
    if (!isColor(r.color)) e.push(`${p}[${i}].color: color inválido (${JSON.stringify(r.color)})`);
    if (r.k !== undefined && !isNum(r.k, 0, 1)) e.push(`${p}[${i}].k: debe estar entre 0 y 1`);
    if (r.i !== undefined && !isNum(r.i, 0, 3)) e.push(`${p}[${i}].i: debe estar entre 0 y 3`);
  });
}
function vParticles(s: unknown, p: string, e: string[]) {
  if (s === undefined) return; if (!isObj(s)) return void e.push(`${p}: debe ser un objeto`);
  if (s.kind !== undefined && !PARTICLES.includes(s.kind as string)) e.push(`${p}.kind: debe ser ${PARTICLES.join(", ")}`);
  if (s.count !== undefined && !(Number.isInteger(s.count) && isNum(s.count, 0, MAX_PARTICLES))) e.push(`${p}.count: entero entre 0 y ${MAX_PARTICLES}`);
  if (s.colors !== undefined && !(Array.isArray(s.colors) && s.colors.length >= 1 && s.colors.length <= 8 && s.colors.every(isColor))) e.push(`${p}.colors: de 1 a 8 colores válidos`);
  if (s.size !== undefined && !isNum(s.size, 1, 24)) e.push(`${p}.size: debe estar entre 1 y 24`);
  if (s.fall !== undefined && !isNum(s.fall, 0, 5)) e.push(`${p}.fall: debe estar entre 0 y 5`);
  if (s.sway !== undefined && !isNum(s.sway, 0, 3)) e.push(`${p}.sway: debe estar entre 0 y 3`);
}
function vTint(s: unknown, p: string, e: string[]) {
  if (s === undefined) return; if (!isObj(s)) return void e.push(`${p}: debe ser un objeto`);
  if (!isColor(s.c)) e.push(`${p}.c: color inválido`);
  if (!isNum(s.k, 0, 1)) e.push(`${p}.k: debe estar entre 0 y 1`);
}
function vWorldExtras(w: Obj, e: string[]) {
  if (w.rampSmooth !== undefined && typeof w.rampSmooth !== "boolean") e.push("world.rampSmooth: verdadero o falso");
  if (w.shadow !== undefined) {
    const o = w.shadow;
    if (!isObj(o)) e.push("world.shadow: debe ser un objeto");
    else { if (o.soft !== undefined && !isNum(o.soft, 0, 12)) e.push("world.shadow.soft: entre 0 y 12"); if (o.intensity !== undefined && !isNum(o.intensity, 0, 1)) e.push("world.shadow.intensity: entre 0 y 1"); }
  }
  if (w.actors !== undefined) {
    const a = w.actors;
    if (!isObj(a)) e.push("world.actors: debe ser un objeto");
    else {
      if (a.fill !== undefined && !isNum(a.fill, 0, 1)) e.push("world.actors.fill: entre 0 y 1");
      if (a.overPost !== undefined && typeof a.overPost !== "boolean") e.push("world.actors.overPost: verdadero o falso");
      if (a.floor !== undefined) { if (!isObj(a.floor) || !isColor(a.floor.color) || !isNum(a.floor.k, 0, 1)) e.push("world.actors.floor: {color, k 0–1}"); }
      if (a.outline !== undefined) { if (!isObj(a.outline) || !isColor(a.outline.color) || !isNum(a.outline.scale, 0, 4)) e.push("world.actors.outline: {color, scale 0–4}"); }
    }
  }
  if (w.render !== undefined) {
    const r = w.render;
    if (!isObj(r)) e.push("world.render: debe ser un objeto");
    else {
      if (r.pixel !== undefined && !(r.pixel === 0 || (typeof r.pixel === "number" && Number.isInteger(r.pixel) && isNum(r.pixel, 2, 8)))) e.push("world.render.pixel: 0 (apagado) o un entero de 2 a 8");
      if (r.dither !== undefined && !isNum(r.dither, 0, 1)) e.push("world.render.dither: entre 0 y 1");
      if (r.palette !== undefined && !(Array.isArray(r.palette) && r.palette.length <= MAX_PALETTE && r.palette.every(isColor))) e.push(`world.render.palette: hasta ${MAX_PALETTE} colores válidos`);
    }
  }
}
function vVideoPalette(p: unknown, e: string[]) {
  if (p === undefined) return;
  if (!isObj(p)) return void e.push("video.paleta: debe ser un objeto");
  for (const k of Object.keys(p)) {
    if (!VIDEO_PALETTE_KEYS.includes(k)) { e.push(`video.paleta.${k}: nombre desconocido`); continue; }
    const v = p[k];
    if (!(isColor(v) || (Array.isArray(v) && v.length >= 1 && v.length <= 8 && v.every(isColor)))) e.push(`video.paleta.${k}: un color o una lista de colores`);
  }
}
function vUiTokens(t: unknown, p: string, e: string[]) {
  if (t === undefined) return; if (!isObj(t)) return void e.push(`${p}: debe ser un objeto`);
  for (const k of Object.keys(t)) {
    if (!UI_KEYS.includes(k)) { e.push(`${p}.${k}: token desconocido`); continue; }
    if (RGB_KEYS.has(k)) { if (typeof t[k] !== "string" || !/^\d{1,3},\d{1,3},\d{1,3}$/.test(t[k] as string)) e.push(`${p}.${k}: debe ser "r,g,b"`); }
    else if (!isColor(t[k])) e.push(`${p}.${k}: color inválido (${JSON.stringify(t[k])})`);
  }
}
const safeCss = (v: unknown, max = 400) => typeof v === "string" && v.length > 0 && v.length <= max && !UNSAFE.test(v);

export function validateTheme(raw: unknown): Validation<ThemeDef> {
  const e: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ["el tema debe ser un objeto JSON"] };
  if (raw.schema !== "pradera.theme/1") e.push(`schema: debe ser "pradera.theme/1"`);
  if (typeof raw.id !== "string" || !ID.test(raw.id)) e.push("id: minúsculas, números y guiones (máx. 40)");
  if (typeof raw.nombre !== "string" || !raw.nombre.trim() || raw.nombre.length > 60) e.push("nombre: texto de 1 a 60 caracteres");
  if (raw.extends !== undefined && (typeof raw.extends !== "string" || !ID.test(raw.extends))) e.push("extends: id de otro tema");
  if (raw.modos !== undefined && !(Array.isArray(raw.modos) && raw.modos.length >= 1 && raw.modos.every(m => m === "claro" || m === "oscuro"))) e.push(`modos: lista con "claro" y/o "oscuro"`);
  const w = raw.world;
  if (w !== undefined) {
    if (!isObj(w)) e.push("world: debe ser un objeto");
    else {
      if (w.start !== undefined && w.start !== "day" && w.start !== "night") e.push(`world.start: "day" o "night"`);
      if (w.ramp !== undefined && !(Array.isArray(w.ramp) && w.ramp.length >= 2 && w.ramp.length <= 4 && w.ramp.every((n, i, a) => Number.isInteger(n) && isNum(n, 0, 255) && (i === 0 || n >= a[i - 1])))) e.push("world.ramp: de 2 a 4 tonos enteros (0–255) de menor a mayor");
      if (w.outline !== undefined) {
        const o = w.outline;
        if (!isObj(o)) e.push("world.outline: debe ser un objeto");
        else {
          if (o.mode !== undefined && o.mode !== "hull" && o.mode !== "none") e.push(`world.outline.mode: "hull" o "none"`);
          if (o.color !== undefined && !isColor(o.color)) e.push("world.outline.color: color inválido");
          if (o.scale !== undefined && !isNum(o.scale, 0, 3)) e.push("world.outline.scale: entre 0 y 3");
        }
      }
      for (const d of ["day", "night"]) { const x = (w as Obj)[d]; if (x !== undefined) { if (!isObj(x)) e.push(`world.${d}: debe ser un objeto`); else { vSky(x.sky, `world.${d}.sky`, e); vLight(x.light, `world.${d}.light`, e); } } }
      vRecolor(w.recolor, "world.recolor", e); vRecolor(w.emissive, "world.emissive", e);
      if (w.post !== undefined) {
        if (!Array.isArray(w.post) || w.post.length > 4) e.push("world.post: lista de hasta 4 pasos");
        else w.post.forEach((x, i) => { if (!isObj(x) || x.pass !== "bloom" || !isNum(x.strength, 0, 3) || !isNum(x.radius, 0, 1) || !isNum(x.threshold, 0, 1)) e.push(`world.post[${i}]: {pass:"bloom", strength 0–3, radius 0–1, threshold 0–1}`); });
      }
      vParticles(w.particles, "world.particles", e); vWorldExtras(w, e);
      if (w.ring !== undefined && !isColor(w.ring)) e.push("world.ring: color inválido");
    }
  }
  const u = raw.ui;
  if (u !== undefined) {
    if (!isObj(u)) e.push("ui: debe ser un objeto");
    else {
      if (u.radius !== undefined && !isNum(u.radius, 0, 2)) e.push("ui.radius: entre 0 y 2");
      if (u.pill !== undefined && !isNum(u.pill, 0, 999)) e.push("ui.pill: entre 0 y 999");
      if (u.blur !== undefined && !isNum(u.blur, 0, 40)) e.push("ui.blur: entre 0 y 40");
      if (u.shadow !== undefined && !safeCss(u.shadow, 300)) e.push("ui.shadow: sombra CSS simple (sin ; { } < > url())");
      if (u.scanlines !== undefined && typeof u.scanlines !== "boolean") e.push("ui.scanlines: verdadero o falso");
      if (u.skin !== undefined && !(SKINS as readonly unknown[]).includes(u.skin)) e.push(`ui.skin: ${SKINS.join(", ")}`);
      if (u.pixelFont !== undefined && typeof u.pixelFont !== "boolean") e.push("ui.pixelFont: verdadero o falso");
      if (u.fonts !== undefined) { if (!isObj(u.fonts)) e.push("ui.fonts: debe ser un objeto"); else for (const k of ["display", "body", "mono"]) if (u.fonts[k] !== undefined && !safeCss(u.fonts[k])) e.push(`ui.fonts.${k}: pila de fuentes CSS simple`); }
      vUiTokens(u.claro, "ui.claro", e); vUiTokens(u.oscuro, "ui.oscuro", e);
    }
  }
  const v = raw.video;
  if (v !== undefined) {
    if (!isObj(v)) e.push("video: debe ser un objeto");
    else {
      if (v.colores !== undefined) { const c = v.colores; if (!isObj(c)) e.push("video.colores: debe ser un objeto"); else for (const k of ["fondo", "texto", "acento", "tenue"]) if (c[k] !== undefined && !isColor(c[k])) e.push(`video.colores.${k}: color inválido`); }
      vVideoPalette(v.paleta, e);
    }
  }
  return e.length ? { ok: false, errors: e } : { ok: true, errors: [], value: raw as unknown as ThemeDef };
}

export function validateMod(raw: unknown): Validation<ThemeModDef> {
  const e: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ["el modificador debe ser un objeto JSON"] };
  if (raw.schema !== "pradera.theme.mod/1") e.push(`schema: debe ser "pradera.theme.mod/1"`);
  if (typeof raw.id !== "string" || !ID.test(raw.id)) e.push("id: minúsculas, números y guiones");
  if (typeof raw.nombre !== "string" || !raw.nombre.trim()) e.push("nombre: obligatorio");
  if (raw.tipo !== "estacion") e.push(`tipo: "estacion"`);
  const w = raw.world;
  if (w !== undefined) {
    if (!isObj(w)) e.push("world: debe ser un objeto");
    else {
      const t = w.tint;
      if (t !== undefined) { if (!isObj(t)) e.push("world.tint: debe ser un objeto"); else for (const k of ["sky", "fog", "light"]) vTint(t[k], `world.tint.${k}`, e); }
      vRecolor(w.recolor, "world.recolor", e); vRecolor(w.emissive, "world.emissive", e); vParticles(w.particles, "world.particles", e);
      for (const k of Object.keys(w)) if (!["tint", "recolor", "emissive", "particles"].includes(k)) e.push(`world.${k}: un modificador no puede tocar «${k}» (solo recolor, cielo/luz y partículas)`);
    }
  }
  for (const k of Object.keys(raw)) if (!["schema", "id", "nombre", "tipo", "world", "descripcion"].includes(k)) e.push(`${k}: un modificador no puede traer «${k}»`);
  return e.length ? { ok: false, errors: e } : { ok: true, errors: [], value: raw as unknown as ThemeModDef };
}

// ---------------------------------------------------------------- resolución
export const normSeason = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
export interface ResolveEnv {
  /** El IDE está en un tema oscuro (clase `vscode-dark` / `vscode-high-contrast` del body). */
  vscodeDark?: boolean;
  /** Valores de las variables `--vscode-*` (ver VSCODE_VARS). */
  vscode?: Record<string, string>;
  /** Alto contraste del IDE: manda sobre cualquier tema (se fuerza «nativo»). */
  highContrast?: boolean;
}
export function defaultConfig(): ThemeConfig { return { tema: DEFAULT_THEME_ID, modo: "claro", estacion: "ninguna" }; }
export function normalizeConfig(c: Partial<ThemeConfig> | undefined): ThemeConfig {
  const d = defaultConfig();
  return { tema: typeof c?.tema === "string" && c.tema ? c.tema : d.tema, modo: c?.modo === "oscuro" || c?.modo === "nativo" || c?.modo === "claro" ? c.modo : d.modo, estacion: normSeason(c?.estacion) || "ninguna" };
}

function chainOf(def: ThemeDef, byId: Map<string, ThemeDef>, warnings: string[]): ThemeDef[] {
  const chain: ThemeDef[] = [def], seen = new Set([def.id]);
  for (let cur = def; cur.extends && chain.length < 6;) {
    const up = byId.get(cur.extends);
    if (!up) { warnings.push(`El tema «${cur.id}» hereda de «${cur.extends}», que no existe: se ignora.`); break; }
    if (seen.has(up.id)) { warnings.push(`El tema «${cur.id}» tiene una herencia circular: se corta en «${up.id}».`); break; }
    seen.add(up.id); chain.unshift(up); cur = up;
  }
  return chain;
}

function tintWorld(w: ThemeWorld, m: NonNullable<ThemeModDef["world"]>) {
  const tint = (c: string, t?: ThemeTint) => (t ? mix(c, t.c, t.k) : c);
  const t = m.tint ?? {};
  for (const p of [w.day, w.night] as ThemePalette[]) {
    p.sky.top = tint(p.sky.top, t.sky); p.sky.horizon = tint(p.sky.horizon, t.sky);
    p.sky.fog = tint(p.sky.fog, t.fog ?? t.sky);
    if (t.sky) p.sky.cloud = mix(p.sky.cloud, t.sky.c, t.sky.k * 0.5);
    p.light.hemiSky = tint(p.light.hemiSky, t.light); p.light.sun = tint(p.light.sun, t.light);
  }
}

/** Resuelve el tema pedido: herencia → modo → estación. Nunca falla: ante un tema roto vuelve al por defecto y lo dice en `warnings`. */
export function resolveTheme(themes: ThemeDef[], mods: ThemeModDef[], cfgIn: Partial<ThemeConfig> | undefined, env: ResolveEnv = {}): ResolvedTheme {
  const cfg = normalizeConfig(cfgIn), warnings: string[] = [];
  const byId = new Map(themes.map(t => [t.id, t]));
  let def = byId.get(cfg.tema);
  if (!def) { if (cfg.tema !== DEFAULT_THEME_ID) warnings.push(`El tema «${cfg.tema}» no existe: se usa «${DEFAULT_THEME_ID}».`); def = BUILTIN_THEME; }
  else { const v = validateTheme(def); if (!v.ok) { warnings.push(`El tema «${cfg.tema}» no es válido (${v.errors.slice(0, 3).join("; ")}): se usa «${DEFAULT_THEME_ID}».`); def = BUILTIN_THEME; } }
  const chain = chainOf(def, byId, warnings);
  let merged: ThemeDef = clone(BUILTIN_THEME);
  for (const t of chain) if (t !== BUILTIN_THEME) merged = deepMerge(merged, clone(t)) as ThemeDef;
  const modos = (merged.modos?.length ? merged.modos : ["claro", "oscuro"]) as ThemeVariant[];

  let mode: ThemeMode = env.highContrast ? "nativo" : cfg.modo;
  const dark = mode === "oscuro" || (mode === "nativo" && !!env.vscodeDark);
  let variant: ThemeVariant = dark ? "oscuro" : "claro";
  if (mode !== "nativo" && !modos.includes(variant)) { warnings.push(`El tema «${merged.id}» no tiene variante ${variant}: se usa ${modos[0]}.`); variant = modos[0]; }
  const kindDark = variant === "oscuro";

  const world = clone(merged.world) as unknown as ThemeWorld;
  let season = "ninguna";
  const sid = cfg.estacion;
  if (sid !== "ninguna") {
    const mod = mods.find(m => m.id === sid && m.tipo === "estacion");
    if (!mod) warnings.push(`La estación «${cfg.estacion}» no existe: se muestra sin estación.`);
    else {
      season = mod.id;
      const mw = mod.world ?? {};
      tintWorld(world, mw);
      world.recolor = [...world.recolor, ...(mw.recolor ?? [])];
      world.emissive = [...world.emissive, ...(mw.emissive ?? [])];
      if (mw.particles) world.particles = { ...world.particles, ...mw.particles };
    }
  }
  world.particles.count = Math.min(MAX_PARTICLES, Math.max(0, Math.round(world.particles.count)));

  // interfaz: variante explícita (o, en modo nativo, solo la base + los colores del IDE)
  const ui = merged.ui as unknown as { claro: UiTokens; oscuro: UiTokens; radius: number; pill: number; blur: number; shadow: string; fonts: { display: string; body: string; mono: string }; scanlines: boolean; skin: ResolvedTheme["ui"]["skin"]; pixelFont: boolean };
  let explicit: UiTokens = { ...(ui[variant] ?? {}) };
  if (mode === "nativo") {
    const base: UiTokens = {};
    for (const k of BASE_KEYS) if (explicit[k] !== undefined) base[k] = explicit[k];
    explicit = { ...base, ...nativeBase(env.vscode, kindDark) };
    if (env.vscode && parseColor(env.vscode["--vscode-editor-background"])) { delete explicit.page; delete explicit.loadA; delete explicit.loadB; }
  }
  const tokens = fixContrast(deriveUi(explicit, kindDark));
  const css = uiToCss(tokens, ui);
  return { id: merged.id, nombre: merged.nombre, variant, mode, season, world, ui: { tokens, css, scanlines: !!ui.scanlines, skin: ui.skin ?? "plain", pixelFont: !!ui.pixelFont }, video: clone(merged.video as ResolvedTheme["video"]), warnings };
}

// ---------------------------------------------------------------- video
/** Si el flujo no define `colores`, la escena usa los del tema activo; si define solo algunos, los demás salen del tema. Lo que el flujo fija manda. */
export function withThemeColors(params: unknown, colores: VideoColors | undefined): unknown {
  if (!colores) return params;
  let p: unknown = params;
  if (typeof p === "string") { const s = p.trim(); if (!s) p = {}; else { try { p = JSON.parse(s); } catch { return params; } } }
  if (p === undefined || p === null) p = {};
  if (!isObj(p)) return params;
  const given = isObj(p.colores) ? p.colores : {};
  const merged: Obj = { ...colores };
  for (const k of Object.keys(given)) if (given[k] !== undefined && given[k] !== null && given[k] !== "") merged[k] = given[k];
  return { ...p, colores: merged };
}

/** La escena «camara-pixel» usa la paleta del tema (si la trae) salvo lo que el flujo fije en `paleta`: un nombre de paleta del flujo manda por completo; un objeto se completa con el del tema. */
export function withThemePalette(params: unknown, scene: string, paleta: Record<string, string | string[]> | undefined): unknown {
  if (!paleta || scene !== "camara-pixel") return params;
  let p: unknown = params;
  if (typeof p === "string") { const t = p.trim(); if (!t) p = {}; else { try { p = JSON.parse(t); } catch { return params; } } }
  if (p === undefined || p === null) p = {};
  if (!isObj(p)) return params;
  if (typeof p.paleta === "string" && p.paleta.trim()) return p;
  const given = isObj(p.paleta) ? p.paleta : {};
  return { ...p, paleta: { ...paleta, ...given } };
}

// ---------------------------------------------------------------- material (lo usa el mundo 3D)
/** ¿El nombre del material calza con el patrón (comodín *, sin distinguir mayúsculas)? */
export function matchMaterial(pattern: string, name: string): boolean {
  const re = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$", "i");
  return re.test(name);
}
/** Reglas de recoloreado que le tocan a un material, en orden. */
export function recolorFor(name: string, rules: ThemeRecolor[]): ThemeRecolor[] { return rules.filter(r => matchMaterial(r.match, name)); }
export type { VideoColors };
