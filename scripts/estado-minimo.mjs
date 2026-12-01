// Estado mínimo para las pruebas del camino real del host (test/publicaciones-host.ts → PRADERA_ESTADO_MIN) a partir de una COPIA de state.vscdb.
// Uso: node scripts/estado-minimo.mjs <state.vscdb copiado> <salida.json> [botId…]   (sin bots: los de las piezas de publicaciones.json hermano)
// Solo LEE la copia. Sale: `templates` y `bots` de esos bots y `gruposCuentas`. Se quitan de `vars` los valores de claves que parecen secretos (TOKEN, KEY, SECRET, PASSWORD):
// nunca se escribe una credencial ni se manda a ninguna parte.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const [, , origen, salida, ...ids] = process.argv;
if (!origen || !salida) { console.error("uso: node scripts/estado-minimo.mjs <state.vscdb> <salida.json> [botId…]"); process.exit(2); }
const db = new DatabaseSync(origen, { readOnly: true });
const fila = db.prepare("select value from ItemTable where key = 'pradera.pradera'").get();
if (!fila) { console.error("la copia no trae «pradera.pradera»"); process.exit(1); }
const est = JSON.parse(fila.value);
let usados = ids;
if (!usados.length) {
  const hermano = path.join(path.dirname(origen), "publicaciones.json");
  usados = [...new Set(JSON.parse(fs.readFileSync(hermano, "utf8")).map(p => p.botId))];
}
const secreto = k => /TOKEN|KEY|SECRET|PASSWORD|PASS\b|CLAVE/i.test(k);
const bots = est.bots.filter(b => usados.includes(b.id)).map(b => ({ ...b, vars: Object.fromEntries(Object.entries(b.vars ?? {}).filter(([k]) => !secreto(k))) }));
const plantillas = new Set(bots.map(b => b.template?.id).filter(Boolean));
const templates = est.templates.filter(t => plantillas.has(t.id));
fs.writeFileSync(salida, JSON.stringify({ templates, bots, gruposCuentas: est.gruposCuentas ?? [] }));
console.log(`${bots.length} bots (${bots.map(b => b.name).join(", ")}) · ${templates.length} plantillas · ${(est.gruposCuentas ?? []).length} marcas → ${salida}`);
