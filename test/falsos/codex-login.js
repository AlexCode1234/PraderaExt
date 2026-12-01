// CLI FALSO de Codex para test/conexiones-cli.ts: imita `codex login --device-auth`, `codex login status` y su ayuda. NO es el programa real: no inicia sesión en nada, no usa red ni gasta cupo.
// El escenario lo manda FALSO_MODO; FALSO_DIR es la carpeta donde deja lo que recibió. La «sesión» es un archivo sesion.ok dentro de CODEX_HOME.
const fs = require("fs"), path = require("path");
const a = process.argv.slice(2), e = process.env, fd = e.FALSO_DIR || ".", modo = e.FALSO_MODO || "ok";
const home = e.CODEX_HOME || "", marca = path.join(home, "sesion.ok");
const reg = x => { try { fs.appendFileSync(path.join(fd, "llamadas.log"), JSON.stringify(x) + "\n"); } catch { /* sin carpeta */ } };
if (a[0] === "--version") { console.log("codex falso 1.0"); process.exit(0); }
reg({ args: a });
if (a[0] === "login" && a.includes("--help")) {
  console.log("Manage login"); console.log("Usage: codex login [OPTIONS] [COMMAND]"); console.log("Commands:");
  if (modo !== "sin-estado") console.log("  status  Show login status");
  console.log("Options:"); console.log("      --with-api-key");
  if (modo !== "sin-device") console.log("      --device-auth"); process.exit(0);
}
if (a[0] === "login" && a[1] === "status") { const ok = fs.existsSync(marca); console.log(ok ? "Logged in using ChatGPT" : "Not logged in"); process.exit(ok ? 0 : 1); }
if (a[0] === "debug" && a[1] === "models") { console.log(JSON.stringify({ models: [{ slug: "gpt-falso-1", display_name: "GPT Falso 1", visibility: "list" }] })); process.exit(0); }
if (!(a[0] === "login" && a.includes("--device-auth"))) { reg({ modelo: true }); process.stdout.write("codex:ok"); return; }
// ---- login --device-auth
const flujo = modo.startsWith("sin-") ? "ok" : modo;
fs.writeFileSync(path.join(fd, "pid.txt"), String(process.pid));
fs.writeFileSync(path.join(fd, "entorno.json"), JSON.stringify({ args: a, home: e.CODEX_HOME || null, openai: e.OPENAI_API_KEY || null, cfg: e.CLAUDE_CONFIG_DIR || null }));
const crudo = "SALIDA-CRUDA-" + (e.FALSO_CANARIO || "");
console.log(crudo); console.error(crudo + "-ERR"); fs.writeFileSync(path.join(fd, "impreso.txt"), crudo);
const ESC = String.fromCharCode(27);
const url = flujo === "ajena" ? "https://auth.openai.com.evil.com/codex/device" : "https://auth.openai.com/codex/device";
const esperaGo = () => new Promise(r => { const t = setInterval(() => { if (fs.existsSync(path.join(fd, "go"))) { clearInterval(t); r(); } }, 40); });
const colgar = () => setTimeout(() => {}, 120000);
(async () => {
  if (flujo === "mudo") return colgar();
  if (flujo === "falla") { console.error("boom"); process.exit(3); }
  console.log("Follow these steps to sign in with ChatGPT using device code authorization:");
  console.log("1. Open this link in your browser and sign in to your account");
  console.log("   " + ESC + "[94m" + url + ESC + "[0m");
  console.log("2. Enter this one-time code (expires in 15 minutes)");
  console.log("   " + ESC + "[94mABCD-12345" + ESC + "[0m");
  if (flujo === "ajena" || flujo === "espera") return colgar();
  await esperaGo(); fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(marca, "1"); process.exit(0);
})();
