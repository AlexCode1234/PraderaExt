/**
 * Compuertas por grupo (0.37.16): `npm run test:nucleo` y `npm run test:canales`.
 *   node test/grupo.mjs nucleo     → todo lo que NO es de canales (bots, objetivos, plantillas, motor, video, guiones, audio, sonido, OCR, chat, control, higiene, lo aprendido…)
 *   node test/grupo.mjs canales    → publicaciones, cadencia, redes, LinkedIn, Meta, TikTok, YouTube, conectores de redes, ficha y lista de publicaciones
 *   --lista                        → muestra qué baterías y qué unitarios entran en el grupo, sin correr nada
 * Corre las baterías del arnés con test/correr.mjs (en paralelo) y después cada unitario suelto (test/unitarios-*.mjs). Termina con código ≠ 0 si CUALQUIERA falla,
 * y al final lista POR NOMBRE lo que falló. Para usarlo como compuerta antes de empaquetar. La lista de canales es la única que se mantiene a mano: lo que no esté ahí es núcleo.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const grupo = process.argv[2];
if (!["nucleo", "canales"].includes(grupo)) { console.error("uso: node test/grupo.mjs nucleo|canales [--lista]"); process.exit(2); }

/** Baterías del arnés (test/harness.ts) que son de canales; el resto es núcleo. */
const BATERIAS_CANALES = ["publicacion-web", "linkedin", "meta", "redes-web", "conectores"];
/** Unitarios sueltos (test/unitarios-<nombre>.mjs) que son de canales; el resto es núcleo. */
const UNITARIOS_CANALES = ["audio-publicacion", "cadencia", "ficha-publicacion", "gestion-redes", "homura-redes", "lista-publicaciones", "preguntas-publicaciones", "privacidad-tiktok",
  "publicaciones", "publicaciones-corrida", "publicaciones-host", "publicaciones-unificada", "redes-0379", "redes-video", "refresco-publicaciones", "tiktok-cuenta", "tiktok-oauth", "youtube", "youtube-studio"];

const todas = JSON.parse(spawnSync(process.execPath, [path.join(RAIZ, "test/.out/harness.cjs"), "--lista"], { cwd: RAIZ, encoding: "utf8", maxBuffer: 1 << 24 }).stdout.trim().split("\n").pop() || "[]").map(b => b.nombre);
const sueltos = fs.readdirSync(path.join(RAIZ, "test")).filter(f => /^unitarios-.+\.mjs$/.test(f)).map(f => f.slice("unitarios-".length, -".mjs".length));
const esCanal = (n, lista) => lista.includes(n);
const baterias = todas.filter(b => esCanal(b, BATERIAS_CANALES) === (grupo === "canales")), unitarios = sueltos.filter(u => esCanal(u, UNITARIOS_CANALES) === (grupo === "canales"));
// la lista de canales no puede quedar apuntando a algo que ya no existe (un nombre mal escrito dejaría una prueba de canales colándose al núcleo)
const huerfanos = [...BATERIAS_CANALES.filter(b => todas.length && !todas.includes(b)), ...UNITARIOS_CANALES.filter(u => !sueltos.includes(u))];
if (huerfanos.length) { console.error(`la lista de canales nombra pruebas que no existen: ${huerfanos.join(", ")}`); process.exit(2); }

if (process.argv.includes("--lista")) { console.log(`${grupo}: ${baterias.length} baterías del arnés y ${unitarios.length} unitarios\nbaterías: ${baterias.join(" ")}\nunitarios: ${unitarios.join(" ")}`); process.exit(0); }
if (!todas.length) { console.error("no hay test/.out/harness.cjs: corre antes `node test/compilar.mjs` (o `npm test`)"); process.exit(2); }

const falladas = [];
let r = spawnSync(process.execPath, [path.join(RAIZ, "test/correr.mjs"), ...baterias], { cwd: RAIZ, stdio: ["inherit", "pipe", "inherit"], encoding: "utf8", maxBuffer: 1 << 28 });
process.stdout.write(r.stdout ?? "");
if (r.status !== 0) {
  const m = /FALLAS \(\d+\)\n([\s\S]*?)\n\n\d+ ok/.exec(r.stdout ?? "");
  falladas.push(...(m ? m[1].split("\n").map(l => l.trim()).filter(Boolean).map(l => `[arnés] ${l.slice(0, 160)}`) : [`[arnés] salió con código ${r.status} (sin lista de fallas)`]));
}
for (const u of unitarios) {
  r = spawnSync(process.execPath, [path.join(RAIZ, `test/unitarios-${u}.mjs`)], { cwd: RAIZ, encoding: "utf8", maxBuffer: 1 << 28 });
  const salida = (r.stdout ?? "") + (r.stderr ?? ""), nok = [...salida.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map(x => x[1]);
  console.log(`unitario ${u}: ${r.status === 0 ? "ok" : `FALLA (${nok.length || "?"})`}`);
  if (r.status !== 0) falladas.push(...(nok.length ? nok.map(n => `[${u}] ${n.slice(0, 150)}`) : [`[${u}] salió con código ${r.status}`]));
}
console.log(`\n== ${grupo}: ${baterias.length} baterías del arnés + ${unitarios.length} unitarios · ${falladas.length ? falladas.length + " con falla" : "todo en verde"}`);
for (const f of falladas) console.log("  FALLA " + f);
process.exit(falladas.length ? 1 : 0);
