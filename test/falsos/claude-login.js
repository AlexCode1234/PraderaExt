// CLI FALSO de Claude Code para test/conexiones-cli.ts: imita `claude auth login`, `claude auth status` y sus ayudas. NO es el programa real: no inicia sesión en nada, no usa red ni gasta cupo.
// El escenario lo manda FALSO_MODO; FALSO_DIR es la carpeta donde deja lo que recibió (pid, entorno, llamadas). La «sesión» es un archivo sesion.ok dentro de CLAUDE_CONFIG_DIR.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const a = process.argv.slice(2), e = process.env, fd = e.FALSO_DIR || ".", modo = e.FALSO_MODO || "ok";
const cfg = e.CLAUDE_CONFIG_DIR || "", marca = path.join(cfg, "sesion.ok");
const reg = x => { try { fs.appendFileSync(path.join(fd, "llamadas.log"), JSON.stringify(x) + "\n"); } catch { /* sin carpeta */ } };
if (a[0] === "--version") { console.log("claude falso 1.0"); process.exit(0); }
reg({ args: a });
const ayuda = a.includes("--help");
if (a[0] === "auth" && a[1] === "login" && ayuda) {
  if (modo === "sin-login") { console.error("error: unknown command 'login'"); process.exit(1); }
  console.log("Usage: claude auth login [options]"); console.log("Options:");
  if (modo !== "sin-claudeai") console.log("  --claudeai       Use Claude subscription (default)");
  console.log("  --console        Use Anthropic Console (API usage billing) instead of Claude"); process.exit(0);
}
if (a[0] === "auth" && a[1] === "status" && ayuda) {
  if (modo === "sin-estado") { console.error("error: unknown option '--help'"); process.exit(1); }
  console.log("Usage: claude auth status [options]"); process.exit(0);
}
if (a[0] === "auth" && a[1] === "status") { const ok = fs.existsSync(marca); console.log(JSON.stringify({ loggedIn: ok })); process.exit(ok ? 0 : 1); }
if (!(a[0] === "auth" && a[1] === "login")) {              // cualquier otra cosa (-p …) es una llamada al modelo: queda registrada
  reg({ modelo: true }); process.stdin.resume();
  process.stdin.on("end", () => { process.stdout.write(JSON.stringify({ type: "result", result: "ok", usage: { input_tokens: 1, output_tokens: 1 } })); });
  return;
}
// ---- auth login
const flujo = modo.startsWith("sin-") ? "ok" : modo;
fs.writeFileSync(path.join(fd, "pid.txt"), String(process.pid));
fs.writeFileSync(path.join(fd, "entorno.json"), JSON.stringify({ args: a, cfg: e.CLAUDE_CONFIG_DIR || null, browser: e.BROWSER || null, key: e.ANTHROPIC_API_KEY || null, oauth: e.CLAUDE_CODE_OAUTH_TOKEN || null, codex: e.CODEX_HOME || null }));
const crudo = "SALIDA-CRUDA-" + (e.FALSO_CANARIO || "");
console.log(crudo); console.error(crudo + "-ERR"); fs.writeFileSync(path.join(fd, "impreso.txt"), crudo);
const URL1 = "https://claude.ai/oauth/authorize?client=x&state=abc&scope=a%20b";
/** Como Claude Code: invoca el programa de BROWSER con la dirección como primer argumento (y uno más, que no debe anotarse). */
const abrirNav = u => {
  const b = e.BROWSER; if (!b) return;
  if (process.platform === "win32") cp.spawnSync("cmd.exe", ["/d", "/s", "/c", '""' + b + '" "' + u + '" extra"'], { windowsVerbatimArguments: true });
  else cp.spawnSync(b, [u, "extra"]);
};
const esperaGo = () => new Promise(r => { const t = setInterval(() => { if (fs.existsSync(path.join(fd, "go"))) { clearInterval(t); r(); } }, 40); });
const terminar = () => { fs.mkdirSync(cfg, { recursive: true }); fs.writeFileSync(marca, "1"); process.exit(0); };
const colgar = () => setTimeout(() => {}, 120000);
(async () => {
  if (flujo === "ok") { abrirNav(URL1); await esperaGo(); terminar(); }
  else if (flujo === "stdout") { console.log("If the browser didn't open, visit: https://claude.com/cai/oauth/authorize?x=1"); await esperaGo(); terminar(); }
  else if (flujo === "pega") {
    abrirNav(URL1); console.log("Paste code here if prompted >");
    let s = ""; process.stdin.on("data", d => { s += d; if (s.includes("\n")) { fs.writeFileSync(path.join(fd, "recibido.txt"), s.trim()); terminar(); } });
  }
  else if (flujo === "ajena") { console.log("Open https://claude.ai.evil.com/x or http://claude.ai/y"); abrirNav("https://evil.example/oauth?x=1"); colgar(); }
  else if (flujo === "mudo") colgar();
  else if (flujo === "falla") { console.error("boom"); process.exit(3); }
  else if (flujo === "espera") { abrirNav(URL1); colgar(); }
})();
