/**
 * Skills de dirección del Director de video (2026-11-21). Sin red, sin IA, sin servicios pagados: solo lee `skills/*.md` y el código.
 *  1. cada skill que nombra `skillsDeDirector` existe y tiene frontmatter válido (name, description y triggers);
 *  2. el total que de verdad se carga (`loadSkills` + `skillsParaPaso`, como `llmCall` del motor) cabe en 12.000 caracteres para «video», «historia» y «revisar»,
 *     y las skills de criterio nuevas entran ENTERAS (si una se pasa de su parte, el motor la recortaría sin avisar);
 *  3. todo campo entre comillas invertidas existe en el código (chequeo simple, ver `camposInexistentes`);
 *  4. el ejemplo `json sonido` valida con `validarSonido` y la tabla de QA coincide con `ROL_DE_FALLA`.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as path from "node:path";
import { loadSkills, parseSkill } from "../src/agent/skills";
import { skillsDeDirector, skillsParaPaso } from "../src/agent/contextoCapacidades";
import { validarSonido } from "../src/runner/sonido";
import { rolDeFalla, ROL_DE_FALLA } from "../src/runner/director";

const raiz = process.cwd(); // el runner (.mjs) lo lanza con cwd = raíz del repo, igual que test/director-escalera.ts
const carpetaSkills = path.join(raiz, "skills");
const PRESUPUESTO = 12_000;
const OPERACIONES = ["video", "historia", "revisar"] as const;
const NUEVAS = ["qa-audiovisual", "diseno-de-sonido", "direccion-camara-montaje"];
const leer = (id: string) => fs.readFileSync(path.join(carpetaSkills, id + ".md"), "utf8");
const idsDe = [...new Set(OPERACIONES.flatMap(o => skillsDeDirector(o)))];

test("cada skill de cada operación del Director existe y tiene frontmatter válido", () => {
  for (const o of OPERACIONES) {
    const ids = skillsDeDirector(o);
    assert.equal(new Set(ids).size, ids.length, `«${o}» repite una skill`);
    for (const id of ids) {
      assert.ok(fs.existsSync(path.join(carpetaSkills, id + ".md")), `«${o}»: falta skills/${id}.md`);
      const raw = leer(id);
      assert.match(raw, /^---\r?\n[\s\S]*?\r?\n---\r?\n/, `${id}: sin bloque de frontmatter`);
      const s = parseSkill(id, raw, "pradera");
      assert.ok(s.name.trim() && s.name !== id, `${id}: falta «name»`);
      assert.ok(s.description.trim().length > 20, `${id}: falta «description»`);
      assert.ok(s.triggers.length >= 3, `${id}: faltan «triggers»`);
      assert.ok(s.body.length > 200, `${id}: cuerpo vacío`);
    }
  }
});

test("lo que carga el motor de verdad cabe en 12.000 caracteres para video, historia y revisar", async () => {
  const skills = await loadSkills(carpetaSkills, path.join(raiz, "test", ".out", "sin-skills-de-usuario"));
  for (const o of OPERACIONES) {
    const ids = skillsDeDirector(o);
    // mismo llamado que `llmCall`: el prompt no activa otras skills porque `preferidas` manda
    const cargadas = skillsParaPaso(skills, "dirigir un video con sonido, cámara y montaje", "", PRESUPUESTO, ids);
    assert.deepEqual(cargadas.map(s => s.id), ids, `«${o}»: el motor no cargó la lista completa`);
    const total = cargadas.reduce((n, s) => n + s.body.length, 0);
    console.log(`  ${o}: ${total} caracteres · ` + cargadas.map(s => `${s.id} ${s.body.length}/${skills.find(x => x.id === s.id)!.body.replace(/\r\n/g, "\n").length}`).join(" · "));
    assert.ok(total <= PRESUPUESTO, `«${o}» carga ${total} caracteres (tope ${PRESUPUESTO})`);
    if (o !== "historia") for (const id of ids.filter(x => NUEVAS.includes(x))) {
      const entera = skills.find(s => s.id === id)!.body.replace(/\r\n/g, "\n"), cargada = cargadas.find(s => s.id === id)!.body;
      assert.equal(cargada.length, entera.length, `«${o}»: ${id} se recortó (${cargada.length} de ${entera.length}); acórtala o reduce las anteriores`);
    }
  }
});

/**
 * CHEQUEO DE CAMPOS (simple y a propósito): de cada skill del Director se toman los textos entre comillas invertidas (sin los bloques ```…```)
 * que son un identificador o una ruta con puntos (`audio.sonido`, `nivel_voz_db`, `tira-film`). Cada pieza de la ruta debe aparecer como palabra
 * en el código de `src/runner`, y la última pieza de una ruta con puntos además como clave (`clave:`, `"clave"`, `.clave`). No revisa fragmentos
 * JSON con comillas ni valores con espacios («motorcycle engine»). Los nombres del esquema de Higgsfield (que no viven en este repo) van en EXTERNOS y los ids de plantilla se reconocen por su archivo en templates/.
 */
const EXTERNOS = new Set(["camera_movement"]);
const esPlantilla = (t: string) => fs.existsSync(path.join(raiz, "templates", t + ".flow.json")); // ids de plantilla («video-diario-tecnologia») no son campos
const codigo = fs.readdirSync(path.join(raiz, "src", "runner")).filter(f => f.endsWith(".ts")).map(f => fs.readFileSync(path.join(raiz, "src", "runner", f), "utf8")).join("\n");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const comoPalabra = (p: string) => new RegExp(`(^|[^A-Za-z0-9_-])${esc(p)}($|[^A-Za-z0-9_-])`).test(codigo);
const comoClave = (p: string) => new RegExp(`(["'.]${esc(p)}\\b|\\b${esc(p)}["']?\\s*\\??:)`).test(codigo);
export function camposInexistentes(md: string): string[] {
  const sinBloques = md.replace(/```[\s\S]*?```/g, "");
  const malos: string[] = [];
  for (const m of sinBloques.matchAll(/`([^`\n]+)`/g)) {
    const t = m[1].trim();
    if (EXTERNOS.has(t) || esPlantilla(t) || !/^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)*$/.test(t)) continue;
    const partes = t.split(".");
    if (!partes.every(comoPalabra) || (partes.length > 1 && !comoClave(partes[partes.length - 1]))) malos.push(t);
  }
  return [...new Set(malos)];
}

test("el chequeo de campos detecta un campo inventado (prueba del propio chequeo)", () => {
  assert.deepEqual(camposInexistentes("usa `audio.sonido` y `nivel_voz_db`"), []);
  assert.deepEqual(camposInexistentes("usa `audio.sonidos_magicos` y `volumen_total`"), ["audio.sonidos_magicos", "volumen_total"]);
  assert.deepEqual(camposInexistentes("```json\n{\"campo_falso\":1}\n``` y `motorcycle engine`"), []);
});

test("todo campo entre comillas invertidas en las skills del Director existe en el código", () => {
  for (const id of idsDe) assert.deepEqual(camposInexistentes(leer(id)), [], `${id}: campos que el código no conoce`);
});

test("el ejemplo de sonido de la skill pasa el validador real y la tabla de QA coincide con los roles del motor", () => {
  const bloque = leer("diseno-de-sonido").match(/```json sonido\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(bloque, "diseno-de-sonido: falta el bloque ```json sonido");
  const v = validarSonido(JSON.parse(bloque![1]), 3);
  assert.deepEqual(v.errores, []);
  assert.equal(v.lista.length, 2);
  const qa = leer("qa-audiovisual"), vistos = new Set<string>();
  const ROLES: Record<string, string> = { "cámara": "camara", arte: "arte", guion: "guion", montaje: "montaje", sonido: "sonido" };
  for (const fila of qa.split(/\r?\n/).filter(l => /^\| `/.test(l))) {
    const [ids, rol] = fila.split("|").slice(1, 3).map(x => x.trim());
    for (const id of [...ids.matchAll(/`([^`]+)`/g)].map(x => x[1])) {
      vistos.add(id);
      assert.equal(rolDeFalla(id), ROLES[rol], `qa-audiovisual: «${id}» lo corrige ${rolDeFalla(id)} en el motor, no «${rol}»`);
    }
  }
  for (const id of Object.keys(ROL_DE_FALLA)) assert.ok(vistos.has(id), `qa-audiovisual no cubre la regla «${id}»`);
  assert.equal(rolDeFalla("texto-cortado"), "arte");
});

test("skill del animador Remotion: frontmatter, entra ENTERA en el presupuesto, sus campos existen y nombra las cinco plantillas del estudio", async () => {
  // la skill ya no es una «operación» de director: entra por la técnica «remotion» del pedido (grupo del animador; ver test/remotion.ts)
  assert.notDeepEqual(skillsDeDirector("animacion-remotion"), ["animacion-remotion"]);
  const raw = leer("animacion-remotion"), s = parseSkill("animacion-remotion", raw, "pradera");
  assert.ok(s.name.trim() && s.description.length > 20 && s.triggers.length >= 3 && s.body.length > 200);
  const skills = await loadSkills(carpetaSkills, path.join(raiz, "test", ".out", "sin-skills-de-usuario"));
  const cargadas = skillsParaPaso(skills, "animar una escena remotion", "", PRESUPUESTO, ["animacion-remotion"]);
  const entera = skills.find(x => x.id === "animacion-remotion")!.body.replace(/\r\n/g, "\n");
  assert.equal(cargadas[0].body.length, entera.length, "la skill se recortó");
  assert.ok(entera.length <= PRESUPUESTO);
  assert.deepEqual(camposInexistentes(raw), []);
  for (const p of ["titular", "lista", "grafico", "ui-mock", "contador"]) assert.match(raw, new RegExp(`- ${p}:`));
  assert.match(raw, /`movimiento-real`/); assert.match(raw, /`toma-sostenida`/);
});
