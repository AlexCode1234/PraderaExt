/**
 * Tapado de secretos (0.22.0, movido aquí en la 0.23.0 para que el servidor de herramientas y el guion de verificación lo usen sin traer el navegador): lo que Pradera conoce como
 * secreto y lo que tiene forma de contraseña o token sale como ••••. Lo reexporta src/agent/agenteTurnos.ts.
 */
export const PIDE_CLAVE = /\b(contrase(?:ñ|n)a|password|passwd|pass|clave|token|secret[oa]?|api[_ -]?key|apikey)\b(\s*[:=]\s*|\s+es\s*:?\s*)(["']?)([^\s"']{4,})\3/gi;
const FORMA_TOKEN = /\b(?:(?:sk|pk|ghp|gho|ghs|glpat|xox[abp])[-_][A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{12,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,})\b/g;
/** Tapa los secretos que Pradera conoce y lo que tiene forma de contraseña o token. `pegoClave` = se tapó algo de eso. */
export function taparSecretos(text: string, secretos: string[]): { texto: string; pegoClave: boolean } {
  let t = text, peg = false;
  for (const s of secretos) if (s && s.length >= 4 && t.includes(s)) { t = t.split(s).join("••••"); peg = true; }
  t = t.replace(PIDE_CLAVE, (_m, k: string, sep: string, q: string) => { peg = true; return `${k}${sep}${q}••••${q}`; });
  t = t.replace(FORMA_TOKEN, () => { peg = true; return "••••"; });
  return { texto: t, pegoClave: peg };
}
