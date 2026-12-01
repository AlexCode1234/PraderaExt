/**
 * Skills del agente: recetas en markdown con frontmatter. Vienen de fábrica en <extensión>/skills
 * y el usuario puede agregar las suyas en <globalStorage>/skills (misma forma). Las del usuario
 * con el mismo id pisan a las de fábrica.
 *
 * ---
 * name: Correo
 * description: Leer la bandeja y preparar respuestas
 * triggers: correo, mail, gmail, bandeja, responder
 * ---
 * cuerpo…
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parse as parseYaml } from "yaml";
import type { SkillInfo } from "../types";

export interface Skill extends SkillInfo { triggers: string[]; body: string; directory?: string }

export function parseSkill(id: string, raw: string, source: Skill["source"]): Skill {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  let parsed: unknown = {};
  try { parsed = m ? parseYaml(m[1], { maxAliasCount: 20 }) : {}; }
  catch {
    // Compatibilidad con recetas antiguas que usaban dos puntos sin comillas.
    parsed = Object.fromEntries((m?.[1] ?? "").split(/\r?\n/).filter(line=>line.includes(":"))
      .map(line=>{const i=line.indexOf(":");return [line.slice(0,i).trim().toLowerCase(),line.slice(i+1).trim()];}));
  }
  const meta = (parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>;
  const name = typeof meta.name === "string" ? meta.name : id;
  const description = typeof meta.description === "string" ? meta.description : "";
  const extra = meta.metadata && typeof meta.metadata === "object" && !Array.isArray(meta.metadata) ? meta.metadata as Record<string,unknown> : {};
  const activadores = meta.triggers ?? extra.triggers;
  const triggers = Array.isArray(activadores) ? activadores : String(activadores ?? "").split(",");
  return {
    id, source, name, description,
    triggers: triggers.filter((t): t is string => typeof t === "string").map(norm).filter(Boolean),
    body: (m ? m[2] : raw).trim(),
  };
}
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

async function readDir(dir: string, source: Skill["source"]): Promise<Skill[]> {
  let entries: import("node:fs").Dirent[];
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return []; }
  const skills = await Promise.all(entries.map(async entry => {
    const folder = entry.isDirectory();
    if (!folder && !(entry.isFile() && entry.name.endsWith(".md"))) return undefined;
    const file = folder ? path.join(dir, entry.name, "SKILL.md") : path.join(dir, entry.name);
    try {
      const skill = parseSkill(entry.name.replace(/\.md$/, ""), await fs.readFile(file, "utf8"), source);
      return { ...skill, ...(folder ? { directory: path.dirname(file) } : {}) };
    } catch { return undefined; }
  }));
  return skills.filter((s): s is Skill => !!s);
}

export async function loadSkills(builtinDir: string, userDir: string): Promise<Skill[]> {
  const map = new Map<string, Skill>();
  for (const s of await readDir(builtinDir, "pradera")) map.set(s.id, s);
  for (const s of await readDir(userDir, "usuario")) map.set(s.id, s);
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Skills cuyo disparador aparece en el texto (pedido actual + un poco de historial). Máximo 3 para no inflar el prompt. */
export function matchSkills(skills: Skill[], text: string, max = 3): Skill[] {
  const words = (s: string) => norm(s).replace(/[^a-z0-9]+/g, " ").trim();
  const t = " " + words(text) + " ";
  const query = new Set(words(text).split(" ").filter(w => w.length > 3));
  return skills
    .map(s => ({ s, hits: s.triggers.filter(k => t.includes(" " + words(k) + " ")).length * 4
      + [...new Set(words(s.name + " " + s.description).split(" "))].filter(w => query.has(w)).length }))
    .filter(x => x.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, max).map(x => x.s);
}
