import * as fs from "node:fs";
import * as path from "node:path";
import type { ThemeDef, ThemeModDef } from "./types";
import { BUILTIN_THEME, validateTheme, validateMod } from "./theme";

/**
 * Lee los temas (media/themes/*.json) y los modificadores (media/themes/mods/*.json) de la extensión.
 * Un archivo ilegible o inválido se salta con un aviso; el tema «anime» siempre está (viene dentro del programa).
 */
export function loadThemeFiles(dir: string): { themes: ThemeDef[]; mods: ThemeModDef[]; warnings: string[] } {
  const warnings: string[] = [], themes: ThemeDef[] = [], mods: ThemeModDef[] = [];
  const read = (d: string, check: (raw: unknown) => { ok: boolean; errors: string[]; value?: unknown }, into: unknown[], what: string) => {
    let files: string[] = [];
    try { files = fs.readdirSync(d).filter(f => f.endsWith(".json")).sort(); } catch { return; }
    for (const f of files) {
      try {
        const v = check(JSON.parse(fs.readFileSync(path.join(d, f), "utf8")));
        if (v.ok) into.push(v.value); else warnings.push(`${what} «${f}» no es válido (${v.errors.slice(0, 3).join("; ")}): se ignora.`);
      } catch (e) { warnings.push(`${what} «${f}» no se pudo leer (${e instanceof Error ? e.message : String(e)}): se ignora.`); }
    }
  };
  read(dir, validateTheme, themes, "El tema");
  read(path.join(dir, "mods"), validateMod, mods, "El modificador");
  if (!themes.some(t => t.id === BUILTIN_THEME.id)) themes.unshift(BUILTIN_THEME);
  return { themes, mods, warnings };
}
