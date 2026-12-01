/**
 * Skills de OFICIO (r9, 2026-11-29): animacion-three-cine, animacion-motion-editorial, animacion-datos, animacion-remotion (mejorada), direccion-foto y sonido-mezcla.
 *  1. Forma: frontmatter válido, ≤ 120 líneas, y cada `PK.x` que nombran existe en el kit.
 *  2. Carga real: el motor las entrega por técnica (3d, remotion), por contenido (cifra, tipografía cinética) y por rol (cámara, sonido), ENTERAS en su presupuesto.
 *  3. Los ejemplos funcionan: el canvas corre contra el kit sin excepciones y pasa el prechequeo de la caja; el TSX pasa el validador de Remotion y solo importa lo que el kit exporta.
 *  4. Caja real (Chrome): cada ejemplo `js` pasa la prueba de la caja (movimiento, tope por cuadro) con su estilo; el 3D además es determinista.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as path from "node:path";
import * as PK from "../media/video/pradera-kit.js";
import * as SIM from "../media/video/pradera-simulacion.js";
import { loadSkills, parseSkill } from "../src/agent/skills";
import { idsSkillsAnimacion, skillsDeAnimacion, skillsDeDirector, skillsParaPaso } from "../src/agent/contextoCapacidades";
import { promptUsuarioSimulacion, abrirValidador, type PedidoSimulacion } from "../src/runner/simulacion";
import { validarTsxRemotion, API_KIT } from "../src/runner/remotion";

const K = PK as unknown as Record<string, any>;
const raiz = process.cwd(), dir = path.join(raiz, "skills");
const OFICIO = ["animacion-three-cine", "animacion-motion-editorial", "animacion-datos", "animacion-remotion", "direccion-foto", "sonido-mezcla"];
const leer = (id: string) => fs.readFileSync(path.join(dir, id + ".md"), "utf8");
const bloques = (id: string, lang: string) => [...leer(id).matchAll(new RegExp("```" + lang + "\\r?\\n([\\s\\S]*?)```", "g"))].map(m => m[1]);
const pedido = (x: Partial<PedidoSimulacion> = {}): string => promptUsuarioSimulacion({ idea: "una tarjeta viaja al servidor y vuelve", estilo: "2d", dur: 5, ...x });
const PALETA = { fondo: "#101820", texto: "#f4f1e8", acento: "#ff7a3d", acento2: "#3dd6c6", tenue: "#33424f" };
/** Exportaciones del kit del estudio que usan los ejemplos y que API_KIT no lista (están en el estudio: src/pradera/kit.tsx). */
const KIT_EXTRA = ["Entrada", "Escalonado", "Heroe", "Deriva", "Estela", "Desenfoque", "TextoAjustado"];

function lienzo() {
  let llamadas = 0; const props: Record<string, unknown> = {};
  const obj: Record<string, unknown> = { getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: (s: string) => ({ width: String(s).length * 10 }), createLinearGradient: () => ({ addColorStop() { /* nada */ } }), createPattern: () => null };
  const ctx = new Proxy(obj, { get: (o, k: string) => k in o ? o[k] : k in props ? props[k] : (...a: unknown[]) => { llamadas++; for (const x of a) if (typeof x === "number") assert.ok(Number.isFinite(x), `${k} recibió un número no finito`); }, set: (_o, k: string, v) => { props[k] = v; return true; } });
  return { ctx, n: () => llamadas };
}

test("forma: frontmatter, ≤ 120 líneas y cada PK.x existe en el kit", () => {
  for (const id of OFICIO) {
    const txt = leer(id), sk = parseSkill(id, txt, "pradera");
    assert.ok(sk.name && sk.name !== id && sk.description.length > 40 && sk.triggers.length >= 3 && sk.body.length > 1500, id);
    assert.ok(txt.split(/\r?\n/).length <= 120, `${id}: ${txt.split(/\r?\n/).length} líneas`);
    for (const m of txt.matchAll(/PK\.([a-zA-Z0-9]+)(?:\.([a-zA-Z0-9]+))?/g)) { const v = K[m[1]]; assert.ok(v !== undefined, `${id}: PK.${m[1]} no existe`); if (m[2] && typeof v === "object" && !/^[A-Z]/.test(m[2])) assert.ok(m[2] in v, `${id}: PK.${m[1]}.${m[2]} no existe`); }
  }
});

test("carga real del animador: por técnica (3d, remotion) y por contenido (cifra, tipografía cinética), enteras en su presupuesto; el pedido común no cambia", async () => {
  const todas = await loadSkills(dir, path.join(raiz, "__sin_skills__")), entera = (id: string) => todas.find(x => x.id === id)!.body.replace(/\r\n/g, "\n");
  assert.deepEqual(idsSkillsAnimacion(pedido()), ["animacion-principios", "animacion-actuacion", "animacion-interaccion"], "un pedido sin cifras ni tipografía no carga nada nuevo");
  const casos: Array<[string, string, string[]]> = [
    ["3d", pedido({ estilo: "3d" }), ["animacion-3d-quaternius", "animacion-principios", "animacion-three-cine"]],
    ["remotion", pedido({ tecnicas: [{ tecnica: "remotion", elemento: "titular" }] }), ["animacion-motion-editorial", "animacion-principios", "animacion-remotion"]],
    ["remotion con cifra", pedido({ idea: "el gráfico muestra la cifra de ventas", tecnicas: [{ tecnica: "remotion", elemento: "gráfico" }] }), ["animacion-datos", "animacion-motion-editorial", "animacion-principios", "animacion-remotion"]],
    ["canvas con cifra", pedido({ idea: "dos barras comparan el porcentaje de 2023 y 2026" }), ["animacion-actuacion", "animacion-datos", "animacion-interaccion", "animacion-principios"]],
    ["canvas con tipografía cinética", pedido({ idea: "tipografía cinética con la frase del gancho" }), ["animacion-actuacion", "animacion-interaccion", "animacion-motion-editorial", "animacion-principios"]],
  ];
  for (const [n, p, ids] of casos) {
    const s = skillsDeAnimacion(todas, p);
    assert.deepEqual(s.map(x => x.id).sort(), ids, n);
    for (const x of s) assert.equal(x.body, entera(x.id), `${n}: ${x.id} se recortó (${x.body.length} de ${entera(x.id).length})`);
    console.log(`  ${n}: ${s.reduce((a, x) => a + x.body.length, 0)} caracteres · ${s.map(x => `${x.id} ${x.body.length}`).join(" · ")}`);
  }
  assert.ok(!/(?<![\p{L}])(?:gr[áa]ficos?|cifras?|porcentajes?|estad[íi]sticas?)(?![\p{L}])/iu.test(pedido({ estilo: "3d" })), "el texto fijo del pedido no nombra cifras: la skill de datos entra solo por el contenido");
});

test("carga real de los directores: cámara recibe direccion-foto y sonido recibe sonido-mezcla, enteras dentro de los 12.000 caracteres", async () => {
  const todas = await loadSkills(dir, path.join(raiz, "__sin_skills__"));
  for (const [op, id] of [["produccion-camara", "direccion-foto"], ["produccion-sonido", "sonido-mezcla"]] as const) {
    const ids = skillsDeDirector(op), s = skillsParaPaso(todas, "dirigir el episodio", "", 12_000, ids), total = s.reduce((a, x) => a + x.body.length, 0);
    assert.equal(ids[ids.length - 1], id); assert.deepEqual(s.map(x => x.id), ids, `${op}: el motor no cargó la lista completa`);
    for (const x of s) assert.equal(x.body, todas.find(y => y.id === x.id)!.body.replace(/\r\n/g, "\n"), `${op}: ${x.id} se recortó`);
    assert.ok(total <= 12_000, `${op}: ${total}`); console.log(`  ${op}: ${total} caracteres`);
  }
});

test("ejemplos canvas (2D): corren contra el kit en varios instantes sin excepción ni números no finitos, dibujan y pasan el prechequeo de la caja", () => {
  let n = 0;
  for (const id of ["animacion-motion-editorial", "animacion-datos"]) for (const codigo of bloques(id, "js")) {
    n++; assert.deepEqual(SIM.prechequeo(codigo), [], `${id}: prechequeo`); assert.ok(codigo.length < SIM.LIMITES.maxCaracteres / 2, `${id}: ${codigo.length} caracteres`);
    const f = new Function("PK", "ctx", "t", "w", "h", "paleta", "azar", codigo);
    for (const t of [0, 0.4, 1.13, 1.6, 2.5, 4.9]) { const L = lienzo(); f(PK, L.ctx, t, 1080, 1920, PALETA, () => 0.5); assert.ok(L.n() > 5, `${id}: no dibuja en t=${t}`); }
  }
  assert.equal(n, 2, "un ejemplo canvas por skill");
  for (const codigo of bloques("animacion-three-cine", "js")) assert.deepEqual(SIM.prechequeo(codigo), [], "three-cine: prechequeo");
});

test("ejemplos Remotion: archivo completo que pasa el validador del estudio e importa solo lo que el kit exporta", () => {
  const exporta = new Set([...(/import \{([^}]+)\}/.exec(API_KIT)?.[1] ?? "").split(",").map(x => x.trim()), ...KIT_EXTRA]);
  let n = 0;
  for (const id of ["animacion-motion-editorial", "animacion-datos"]) for (const tsx of bloques(id, "tsx")) {
    n++; const v = validarTsxRemotion(tsx); assert.deepEqual(v.errores, [], id);
    const delKit = /import \{([^}]+)\} from "\.\.\/\.\.\/pradera\/kit"/.exec(tsx)?.[1].split(",").map(x => x.trim()) ?? [];
    assert.ok(delKit.length > 2, `${id}: importa del kit`); for (const x of delKit) assert.ok(exporta.has(x), `${id}: el kit no exporta «${x}»`);
    assert.doesNotMatch(tsx, /#[0-9a-f]{3,8}\b/i, `${id}: colores solo de paleta`);
  }
  assert.equal(n, 2);
});

test("caja real (Chrome): los ejemplos de three-cine (3d), motion-editorial y datos (2d) pasan la prueba de la caja dentro del tope por cuadro; el 3D es determinista", async () => {
  const v = await abrirValidador();
  try {
    for (const [id, estilo] of [["animacion-three-cine", "3d"], ["animacion-motion-editorial", "2d"], ["animacion-datos", "2d"]] as const) {
      const codigo = bloques(id, "js")[0], r = await v.validar({ codigo, estilo, len: 5, semilla: 7 });
      assert.equal(r.ok, true, `${id}: ${r.errores.join(" | ")} · cambio por par ${JSON.stringify((r.medidas as unknown as { movCambio?: number[] }).movCambio)}`);
      const o = [...r.medidas.ms].sort((x, y) => x - y), mediana = o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2;
      assert.ok(o.length >= 3 && mediana <= SIM.LIMITES.msCuadro, `${id}: mediana ${mediana} ms (tope ${SIM.LIMITES.msCuadro})`); console.log(`  ${id}: mediana ${Math.round(mediana * 10) / 10} ms por cuadro`);
    }
    const c3 = bloques("animacion-three-cine", "js")[0], a = await v.cuadros({ codigo: c3, estilo: "3d", len: 5, semilla: 7 }, [0.5, 3.4]), b = await v.cuadros({ codigo: c3, estilo: "3d", len: 5, semilla: 7 }, [0.5, 3.4]);
    assert.deepEqual(a, b, "mismo t = mismos píxeles"); assert.notEqual(a[0], a[1], "el plano cambia entre 0,5 s y 3,4 s");
  } finally { await v.cerrar(); }
});
