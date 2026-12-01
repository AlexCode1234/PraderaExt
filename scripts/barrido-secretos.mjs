// Barrido de secretos: recorre los archivos que irían a git y avisa si hay una llave, un token o una contraseña escrita.
//   node scripts/barrido-secretos.mjs        → imprime archivo:línea y el TIPO de hallazgo; NUNCA el valor. Sale con código 1 si hay alguno.
// La prueba automática (test/elevenlabs.ts → «barrido de secretos») usa este mismo módulo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SKIP_DIRS = new Set(["node_modules", "dist", ".git", ".vscode-test", "out"]);
export const SKIP_PATHS = ["test/.out"];
export const TEXT_EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".md", ".html", ".css", ".txt", ".yml", ".yaml", ".toml", ".env", ".example", ".gitignore", ".vscodeignore", ".svg", ".srt", ".csv", ".ini"]);
/** Una línea con alguna de estas marcas es un dato de prueba o un ejemplo, no un secreto real. */
export const BENIGN = /prueba|ejemplo|example|dummy|fake|falso|ficticio|\btest\b|xxx|\*\*\*|«llave»|\{\{|placeholder|no-es-real|noesreal|tu[_-]?llave|<[^>]*(llave|key|token)[^>]*>/i;

export const PATTERNS = [
  ["llave sk_ / sk- (OpenAI, ElevenLabs…)", /\bsk[_-][A-Za-z0-9_-]{20,}/],
  ["xi-api-key con un valor escrito", /xi-api-key["'`]?\s*[:=]\s*["'`][A-Za-z0-9_-]{16,}["'`]/i],
  ["token de bot de Telegram", /\b\d{8,10}:[A-Za-z0-9_-]{34,}\b/],
  ["llave de AWS", /\bAKIA[0-9A-Z]{16}\b/],
  ["token de GitHub", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["llave privada", /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["contraseña, llave o token con valor escrito", /\b(password|passwd|contrase[nñ]a|secret|api[_-]?key|token)["']?\s*[:=]\s*["'][^"'\s${}]{8,}["']/i],
  ["URL con usuario y contraseña", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]{4,}@[^\s/]+/i],
];

export function* walk(root, dir = root) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name), rel = path.relative(root, abs).split(path.sep).join("/");
    if (e.isDirectory()) { if (SKIP_DIRS.has(e.name) || SKIP_PATHS.includes(rel)) continue; yield* walk(root, abs); continue; }
    if (/\.vsix$/i.test(e.name) || /^\.env(\.|$)/.test(e.name) && !/\.example$/.test(e.name)) { if (/^\.env/.test(e.name)) yield { rel, abs, env: true }; continue; }
    if (TEXT_EXT.has(path.extname(e.name).toLowerCase()) || /^\.(gitignore|vscodeignore)$/.test(e.name)) yield { rel, abs };
  }
}

/** Devuelve [{ archivo, linea, tipo }]: sin el valor. */
export function barrido(root) {
  const out = [];
  for (const f of walk(root)) {
    if (f.env) { out.push({ archivo: f.rel, linea: 0, tipo: "archivo .env con valores (no debe ir a git)" }); continue; }
    let txt; try { txt = fs.readFileSync(f.abs, "utf8"); } catch { continue; }
    if (txt.length > 3_000_000) continue;
    txt.split(/\r?\n/).forEach((l, i) => {
      if (l.length > 2000 && !/sk[_-]|xi-api-key|PRIVATE KEY/.test(l)) return;
      if (BENIGN.test(l)) return;
      for (const [tipo, re] of PATTERNS) if (re.test(l)) { out.push({ archivo: f.rel, linea: i + 1, tipo }); break; }
    });
  }
  return out;
}

const real = p => { try { return fs.realpathSync(p).toLowerCase(); } catch { return String(p).toLowerCase(); } };
if (process.argv[1] && import.meta.url && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const root = path.resolve(process.argv[2] ?? ".");
  const r = barrido(root);
  for (const h of r) console.log(`${h.archivo}:${h.linea} · ${h.tipo}`);
  console.log(r.length ? `\n${r.length} hallazgo(s). El valor NO se imprime: ábrelo en el archivo y muévelo a SecretStorage o a un .env ignorado.` : "Sin hallazgos: no hay llaves, tokens ni contraseñas escritas en los archivos versionables.");
  process.exit(r.length ? 1 : 0);
}
