/**
 * Remotion como técnica de render (2026-11-22): validación del TSX que escribe el animador (lista blanca de imports, sin disco/red/procesos),
 * contrato del CLI del estudio (node + remotion-cli.js, sin shell, cwd = estudio, tope de tiempo, cola única) y el animador que reintenta con el error.
 * Sin red, sin IA y sin Remotion real: el lanzador del proceso es un doble.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  validarTsxRemotion, extraerTsx, importsDe, sinTextos, faltaRemotion, renderRemotion, cuadrosRemotion, animadorRemotion, enColaRemotion, promptRemotion, argsRender,
  ESTUDIO_CLI, ESTUDIO_KIT, IMPORTS_PERMITIDOS, ENTRADA_TSX, PLANTILLAS_REMOTION, type Lanzar,
} from "../src/runner/remotion";
import type { SpecEscena } from "../src/runner/produccion";

const BUENO = `import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import { fade } from "@remotion/transitions/fade";
import { Titular, Zona, onda, useEscena } from "../../pradera/kit";
// un comentario que dice fetch("http://x") y process.exit no cuenta
export const Escena: React.FC = () => {
  const { t, u } = useEscena();
  return <Zona><Titular texto="Tus documentos se quedan en tu disco" resalta={["disco"]} /><div style={{ top: 10 * u, transform: \`translateY(\${onda(t, 2) * 8 * u}px)\` }}>proceso local</div></Zona>;
};
void fade; void AbsoluteFill; void interpolate;
`;

test("validación: el TSX de las plantillas pasa; comentarios y textos no disparan falsos positivos", () => {
  const v = validarTsxRemotion(BUENO); assert.equal(v.ok, true, v.errores.join("|"));
  assert.deepEqual(importsDe(BUENO), ["react", "remotion", "@remotion/transitions/fade", "../../pradera/kit"]);
  const st = sinTextos(`const a = "window.fetch"; // process\nconst b = 'x';`);
  assert.doesNotMatch(st.codigo, /window|process/); assert.deepEqual(st.textos, ["window.fetch", "x"]);
});

test("validación: imports fuera de la lista blanca, disco, red, procesos, eval y escapes al entorno global se rechazan", () => {
  const casos: Array<[string, RegExp]> = [
    [`import fs from "fs";`, /Import no permitido «fs»/],
    [`import { exec } from "child_process";`, /Import no permitido «child_process»/],
    [`import { renderMedia } from "@remotion/renderer";`, /Import no permitido «@remotion\/renderer»/],
    [`import { loadFont } from "@remotion/google-fonts/Inter";`, /Import no permitido «@remotion\/google-fonts\/Inter»/],
    [`import x from "../../../secreto";`, /Import no permitido «\.\.\/\.\.\/\.\.\/secreto»/],
    [`export { a } from "node:net";`, /Import no permitido «node:net»/],
    [`const m = await import("fs");`, /import\(\) dinámico/],
    [`const f = require("fs");`, /«require»/],
    [`fetch("https://x.y");`, /«fetch»/],
    [`new WebSocket(u);`, /«WebSocket»/],
    [`process.env.X;`, /«process»/],
    [`eval(code);`, /«eval»/],
    [`new Function("return 1")();`, /«Function»/],
    [`globalThis.x = 1;`, /«globalThis»/],
    [`window.location = "x";`, /«window»/],
    [`({}).constructor.constructor("return process")();`, /constructor, prototype ni __proto__/],
    [`const k = "constructor"; ({})[k][k]("x");`, /constructor, prototype ni __proto__/],
    [`setTimeout("alert(1)", 0);`, /«setTimeout»/],
    [`<div dangerouslySetInnerHTML={{ __html: h }} />`, /«dangerouslySetInnerHTML»/],
    [`<Img src="https://evil/x.png" />`, /Sin URLs/],
    [`<Img src={staticFile("../../secreto.png")} />`, /Sin URLs/],
    [`open("x");`, /abrir ventanas/],
  ];
  for (const [linea, re] of casos) {
    const v = validarTsxRemotion(`import React from "react";\n${linea}\nexport const Escena: React.FC = () => null;\n`);
    assert.equal(v.ok, false, linea); assert.ok(v.errores.some(e => re.test(e)), `${linea} → ${v.errores.join(" | ")}`);
  }
  assert.match(validarTsxRemotion(`export const Otra = () => null;`).errores.join("|"), /Falta «export const Escena/);
  assert.match(validarTsxRemotion("x".repeat(40_001) + "\nexport const Escena = () => null;").errores.join("|"), /máximo es 40000/);
  assert.equal(validarTsxRemotion("").ok, false);
  assert.ok((IMPORTS_PERMITIDOS as readonly string[]).every(m => !/renderer|bundler|cli|lambda|google-fonts/.test(m)));
});

test("extraerTsx: saca el bloque ```tsx de la respuesta del modelo (o el texto entero si ya es código)", () => {
  assert.equal(extraerTsx("Aquí va:\n```tsx\nexport const Escena = () => null;\n```\nlisto"), "export const Escena = () => null;\n");
  assert.equal(extraerTsx("export const Escena = () => null;"), "export const Escena = () => null;\n");
});

function estudioFalso(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-remotion-"));
  fs.mkdirSync(path.join(d, path.dirname(ESTUDIO_CLI)), { recursive: true }); fs.writeFileSync(path.join(d, ESTUDIO_CLI), "// cli");
  fs.mkdirSync(path.join(d, path.dirname(ESTUDIO_KIT)), { recursive: true }); fs.writeFileSync(path.join(d, ESTUDIO_KIT), "// kit");
  fs.mkdirSync(path.join(d, "src", "pradera", "plantillas"), { recursive: true });
  for (const p of PLANTILLAS_REMOTION) fs.writeFileSync(path.join(d, "src", "pradera", "plantillas", `${p}.tsx`), `// plantilla ${p}\nexport const Escena = () => null;\n`);
  return d;
}
const PED = (estudio: string, out: string) => ({ id: "ep/1 e2", tsx: BUENO, width: 540, height: 960, fps: 30, dur: 4, paleta: { fondo: "#000000", texto: "#ffffff", acento: "#00ff00", acento2: "#ff9900" }, out });

test("estudio: qué le falta (sin carpeta, sin Remotion, sin kit) y listo", () => {
  assert.match(faltaRemotion({ estudio: "" }).join(), /no hay estudio Remotion configurado/);
  assert.match(faltaRemotion({ estudio: path.join(os.tmpdir(), "no-existe-xyz") }).join(), /no existe la carpeta/);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pradera-remotion-vacio-"));
  assert.deepEqual(faltaRemotion({ estudio: d }).length, 2);
  assert.deepEqual(faltaRemotion({ estudio: estudioFalso() }), []);
});

test("render: escribe Escena.tsx + entrada + props en src/gen/<id>/, llama a node con el CLI del estudio (sin shell, cwd = estudio, tope de tiempo) y falla claro", async () => {
  const est = estudioFalso(), out = path.join(est, "salida", "e2.mp4"), vistos: Array<Parameters<Lanzar>[0]> = [];
  const ok: Lanzar = async o => { vistos.push(o); fs.writeFileSync(out, Buffer.alloc(4000)); return { code: 0, signal: null, stdout: "", stderr: "", log: "", truncated: false, timedOut: false, ms: 1234 }; };
  const r = await renderRemotion({ estudio: est, timeoutMs: 90_000 }, PED(est, out), { lanzar: ok });
  assert.equal(r.archivo, path.resolve(out)); assert.equal(r.ms, 1234);
  const gen = path.join(est, "src", "gen", "ep-1-e2");
  assert.equal(fs.readFileSync(path.join(gen, "Escena.tsx"), "utf8"), BUENO);
  assert.equal(fs.readFileSync(path.join(gen, "entrada.tsx"), "utf8"), ENTRADA_TSX);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(gen, "props.json"), "utf8")), { width: 540, height: 960, fps: 30, dur: 4, paleta: PED(est, out).paleta, semilla: 1 });
  const o = vistos[0];
  assert.equal(o.cmd, process.execPath); assert.equal(o.cwd, est); assert.equal(o.timeoutMs, 90_000);
  assert.deepEqual(o.args, argsRender({ estudio: est }, "src/gen/ep-1-e2", path.resolve(out), path.join(gen, "props.json")));
  assert.equal(o.args[0], path.join(est, ESTUDIO_CLI)); assert.equal(o.args[1], "render"); assert.equal(o.args[3], "Escena");
  assert.equal(o.env.ELECTRON_RUN_AS_NODE, "1"); assert.ok(!("PRADERA_SECRETO" in o.env));
  // el TSX inválido no llega al proceso
  const n = vistos.length;
  await assert.rejects(renderRemotion({ estudio: est }, { ...PED(est, out), tsx: `import fs from "fs";\nexport const Escena = () => null;` }, { lanzar: ok }), /no pasó la validación: Import no permitido «fs»/);
  assert.equal(vistos.length, n, "no se lanzó nada");
  await assert.rejects(renderRemotion({ estudio: est }, { ...PED(est, out), dur: 45 }, { lanzar: ok }), /Tamaño o tiempo inválido/);
  const mal: Lanzar = async () => ({ code: 1, signal: null, stdout: "", stderr: "src/gen/x/Escena.tsx: error TS2304: Cannot find name 'Foo'", log: "", truncated: false, timedOut: false, ms: 10 });
  await assert.rejects(renderRemotion({ estudio: est }, PED(est, path.join(est, "otra.mp4")), { lanzar: mal }), /Remotion terminó con error \(código 1\): .*TS2304/);
  const lento: Lanzar = async () => ({ code: null, signal: "SIGKILL", stdout: "", stderr: "", log: "", truncated: false, timedOut: true, ms: 10 });
  await assert.rejects(renderRemotion({ estudio: est, timeoutMs: 30_000 }, PED(est, path.join(est, "otra2.mp4")), { lanzar: lento }), /tardó más de 30 s/);
  await assert.rejects(renderRemotion({ estudio: "" }, PED(est, out), { lanzar: ok }), /no hay estudio Remotion configurado/);
});

test("cola única: dos renders nunca corren a la vez", async () => {
  let vivos = 0, max = 0;
  const tarea = () => enColaRemotion(async () => { vivos++; max = Math.max(max, vivos); await new Promise(r => setTimeout(r, 15)); vivos--; return 1; });
  const fallida = enColaRemotion(async () => { throw new Error("x"); });
  await Promise.all([tarea(), tarea(), tarea(), fallida.catch(() => 0)]);
  assert.equal(max, 1);
});

test("cuadros: usa el ffmpeg del propio estudio (remotion ffmpeg) y devuelve los JPEG en orden", async () => {
  const est = estudioFalso(), dir = path.join(est, "cuadros"), vistos: string[][] = [];
  const lanzar: Lanzar = async o => { vistos.push(o.args); for (const n of ["c0002.jpg", "c0001.jpg", "otro.txt"]) fs.writeFileSync(path.join(dir, n), "x"); return { code: 0, signal: null, stdout: "", stderr: "", log: "", truncated: false, timedOut: false, ms: 5 }; };
  const fr = await cuadrosRemotion({ estudio: est }, "e.mp4", dir, { lanzar });
  assert.deepEqual(fr.map(f => path.basename(f)), ["c0001.jpg", "c0002.jpg"]);
  assert.deepEqual(vistos[0].slice(0, 2), [path.join(est, ESTUDIO_CLI), "ffmpeg"]);
});

const SPEC = {
  formato: "pradera.specEscena/1", episodio: "ep", escena: 2, de: 5, beat: "desarrollo", duracion: 4, aspecto: "9:16", accion: "la app responde con citas", interaccion: "", voz: { quien: "narrador", nombre: "Narrador", texto: "Responde con citas." },
  sujetos: [], lugar: { texto: "pantalla", fondo: "interior" }, mundo: { nombre: "M", descripcion: "oscuro" }, estilo: "2d", paleta: ["#101826", "#f4f1ea", "#ffb703", "#219ebc"],
  tecnicas: [{ elemento: "la UI", tecnica: "remotion", motivo: "UI legible" }], camara: { escena: 2, plano: "medio", lente: "normal", movimiento: "fijo", motivo: "lectura", luz: { clave: "calido", direccion: "frontal", sombras: "suaves", color: "neutra" } },
  sonido: { genero: "lofi", energia: "media", sfx: [] }, reglas: [], contexto: { logline: "L" }, animatic: {},
} as unknown as SpecEscena;

test("animador Remotion: el modelo recibe plantillas, kit y reglas; un TSX inválido vuelve con su error; el render da el clip al tamaño del episodio", async () => {
  const est = estudioFalso(), prompts: string[] = [], pedidos: Array<{ width: number; height: number; fps: number; dur: number; paleta: unknown }> = [];
  const respuestas = ["```tsx\nimport fs from \"fs\";\nexport const Escena = () => null;\n```", "```tsx\n" + BUENO + "```"];
  const anim = animadorRemotion({
    cfg: { estudio: est }, carpeta: path.join(est, "corrida"), width: 540, fps: 30,
    render: async (_c, p) => { pedidos.push(p); return { archivo: p.out, ms: 10 }; },
    cuadros: async (_c, _m, dir) => [path.join(dir, "c0001.jpg"), path.join(dir, "c0002.jpg")],
  });
  const r = await anim(SPEC, { modelo: [{ nombre: "stub", ia: async (_s, p) => { prompts.push(p); return respuestas.shift()!; } }] });
  assert.equal(r.ok, true, r.errores.join("|")); assert.equal(r.llamadas, 2);
  assert.match(prompts[0], /ESCENA 2 de 5/); assert.match(prompts[0], /plantilla «titular»[\s\S]*plantilla «contador»/); assert.match(prompts[0], /<UiMock titulo mensajes/); assert.match(prompts[0], /NADA queda quieto/);
  assert.match(prompts[1], /TU TSX ANTERIOR FALLÓ[\s\S]*Import no permitido «fs»/);
  assert.deepEqual(pedidos.map(p => [p.width, p.height, p.fps, p.dur]), [[540, 960, 30, 4]]); assert.deepEqual(pedidos[0].paleta, { fondo: "#101826", texto: "#f4f1ea", acento: "#ffb703", acento2: "#219ebc" });
  assert.equal(r.clip!.poster, r.clip!.frames[0]); assert.equal(r.clip!.fps, 30); assert.equal(r.clip!.frames.length, 2);
  // el render falla siempre → ok:false con el motivo (nunca lanza); un nivel que no responde sube al siguiente
  const siempre = animadorRemotion({ cfg: { estudio: est }, carpeta: est, width: 540, intentos: 2, render: async () => { throw new Error("Remotion terminó con error (código 1): boom"); }, cuadros: async () => [] });
  const r2 = await siempre(SPEC, { modelo: [{ nombre: "caido", ia: async () => { throw new Error("sin sesión"); } }, { nombre: "bueno", ia: async () => "```tsx\n" + BUENO + "```" }] });
  assert.equal(r2.ok, false); assert.equal(r2.llamadas, 3); assert.ok(r2.errores.some(e => /caido: sin sesión/.test(e))); assert.ok(r2.errores.some(e => /boom/.test(e)));
});

test("prompt del animador Remotion: determinista, con la voz como subtítulo y sin repetirla entera en pantalla", () => {
  assert.equal(promptRemotion(SPEC), promptRemotion(SPEC));
  assert.match(promptRemotion(SPEC), /VOZ \(va en subtítulos abajo, NO la repitas entera en pantalla/);
  assert.match(promptRemotion(SPEC, { errores: ["e1"], previo: "x" }), /TU TSX ANTERIOR FALLÓ\.[\s\S]*- e1[\s\S]*TU TSX ANTERIOR:/);
});

test("skills del animador Remotion: la técnica «remotion» del pedido le carga animacion-remotion por la convención animacion-<técnica> y cabe ENTERA en el presupuesto propio", async () => {
  const { loadSkills } = await import("../src/agent/skills");
  const { tecnicasDelPedido, idsSkillsAnimacion, skillsDeAnimacion, PRESUPUESTO_ANIMACION, PRESUPUESTO_POR_SKILL_EXTRA } = await import("../src/agent/contextoCapacidades");
  const p = promptRemotion(SPEC), raiz = process.cwd();
  assert.deepEqual(tecnicasDelPedido(p).tecnicas, ["remotion"]);
  assert.deepEqual(idsSkillsAnimacion(p).slice(0, 3), ["animacion-principios", "animacion-remotion", "animacion-motion-editorial"]); // r9: + oficio tipográfico (y animacion-datos: el kit del pedido nombra la cifra)
  const todas = await loadSkills(path.join(raiz, "skills"), path.join(raiz, "__sin_skills__")), anim = skillsDeAnimacion(todas, p);
  assert.deepEqual(anim.map(s => s.id).sort(), ["animacion-datos", "animacion-motion-editorial", "animacion-principios", "animacion-remotion"]);
  for (const s of anim) assert.equal(s.body, todas.find(x => x.id === s.id)!.body.replace(/\r\n/g, "\n"), `${s.id} entra entera`);
  assert.ok(anim.reduce((n, s) => n + s.body.length, 0) <= PRESUPUESTO_ANIMACION + 2 * PRESUPUESTO_POR_SKILL_EXTRA);
});

test("el clip Remotion se renderiza al ancho del montaje (ANCHO_MONTAJE = 1080, alto 1920 por el aspecto 9:16), no a un 540 fijo", async () => {
  const { ANCHO_MONTAJE } = await import("../src/runner/produccion");
  assert.equal(ANCHO_MONTAJE, 1080);
  const est = estudioFalso(), pedidos: Array<{ width: number; height: number }> = [];
  const anim = animadorRemotion({ cfg: { estudio: est }, carpeta: path.join(est, "corrida"), width: ANCHO_MONTAJE, fps: 30, render: async (_c, p) => { pedidos.push(p); return { archivo: p.out, ms: 1 }; }, cuadros: async () => [] });
  const r = await anim(SPEC, { modelo: [{ nombre: "stub", ia: async () => "```tsx\n" + BUENO + "```" }] });
  assert.equal(r.ok, true, r.errores.join("|")); assert.deepEqual(pedidos.map(p => [p.width, p.height]), [[1080, 1920]]);
});
