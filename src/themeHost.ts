import * as vscode from "vscode";
import * as path from "node:path";
import type { ThemeConfig, ThemeBundle, VideoColors, ResolvedTheme } from "./types";
import { normalizeConfig, resolveTheme } from "./theme";
import { loadThemeFiles } from "./themeFiles";

/** Lo que eligió la persona en los ajustes `pradera.tema`, `pradera.modo` y `pradera.estacion`. */
export function readThemeConfig(): ThemeConfig {
  const c = vscode.workspace.getConfiguration("pradera");
  return normalizeConfig({ tema: c.get<string>("tema", "anime"), modo: c.get<ThemeConfig["modo"]>("modo", "claro"), estacion: c.get<string>("estacion", "ninguna") });
}
export const themesDir = (extPath: string) => path.join(extPath, "media", "themes");

/** Temas y modificadores disponibles + lo elegido: el webview resuelve (tema × modo × estación) y pinta. */
export function themeBundle(extPath: string): ThemeBundle {
  const { themes, mods, warnings } = loadThemeFiles(themesDir(extPath));
  return { themes, mods, config: readThemeConfig(), warnings };
}

function hostVideo(extPath: string): ResolvedTheme["video"] | undefined {
  try {
    const { themes, mods } = loadThemeFiles(themesDir(extPath));
    const kind = (vscode.window as { activeColorTheme?: { kind: number } }).activeColorTheme?.kind ?? 1;
    return resolveTheme(themes, mods, readThemeConfig(), { vscodeDark: kind === 2 || kind === 3, highContrast: kind >= 3 }).video;
  } catch { return undefined; }
}
/** Colores del tema activo para las escenas de video cuando el flujo no define `colores`. */
export function hostVideoColors(extPath: string): VideoColors | undefined { return hostVideo(extPath)?.colores; }
/** Paleta de la escena «camara-pixel» del tema activo (solo los temas que la traen, p. ej. pixel-art). */
export function hostVideoPaleta(extPath: string): Record<string, string | string[]> | undefined { return hostVideo(extPath)?.paleta; }

/** Guarda en los ajustes lo que eligió el selector de la pradera (solo valores conocidos). */
export async function saveThemeChoice(extPath: string, patch: Partial<ThemeConfig>): Promise<void> {
  const cfg = vscode.workspace.getConfiguration("pradera"), ids = new Set(loadThemeFiles(themesDir(extPath)).themes.map(t => t.id));
  const ok = normalizeConfig({ ...readThemeConfig(), ...patch });
  if (patch.tema !== undefined && ids.has(ok.tema)) await cfg.update("tema", ok.tema, vscode.ConfigurationTarget.Global);
  if (patch.modo !== undefined) await cfg.update("modo", ok.modo, vscode.ConfigurationTarget.Global);
  if (patch.estacion !== undefined) await cfg.update("estacion", ok.estacion === "otono" ? "otoño" : ok.estacion, vscode.ConfigurationTarget.Global);
}
