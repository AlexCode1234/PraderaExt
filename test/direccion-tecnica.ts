import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { direccionSegura, historiaSegura, promptSistemaDirector, validarPlan } from "../src/runner/director";
import { catalogo, lineasDeVoz } from "../src/runner/guion";
import { REGLAS_NARRATIVAS } from "../src/runner/guionEditorial";
import { planDelDia } from "../src/runner/rotacion";

const muestra = JSON.parse(readFileSync("examples/guion-editorial/noticia-clara.json", "utf8")) as {
  textoPost: string; guion: Parameters<typeof lineasDeVoz>[0]; imagenes: Array<{ escena: number; prompt: string }>;
};

test("las noticias técnicas separan atribución, crédito y medición", () => {
  const prompt = promptSistemaDirector(undefined, undefined, { imagenesLocales: true });
  assert.match(prompt, /crédito.*texto del post.*no se narra/i);
  assert.match(REGLAS_NARRATIVAS, /el crédito.*en el texto del post.*nunca narrados/i);
  assert.match(REGLAS_NARRATIVAS, /misma unidad, condiciones y base/);
  assert.match(REGLAS_NARRATIVAS, /promesas.*mediciones independientes/);
});

test("la muestra conserva el enlace como crédito, usa índice relativo y no lo narra", () => {
  const voz = lineasDeVoz(muestra.guion).join(" ");
  assert.match(muestra.textoPost, /a tres veces su velocidad/);
  assert.match(muestra.textoPost, /Artículo: https:\/\/ejemplo\.invalid/);
  assert.match(voz, /Laboratorio Ficticio anuncia/);
  assert.match(voz, /resultado preliminar.*no garantiza ganar siempre/i);
  assert.doesNotMatch(voz, /fuente:|ejemplo\.invalid|según el artículo/i);
  assert.match(JSON.stringify(muestra.guion), /tabla-barras/);
  assert.match(JSON.stringify(muestra.guion), /Índice relativo anunciado/);
  assert.match(voz, /un millón de tokens/);
  assert.match(voz, /unidades de texto/);
  assert.equal(muestra.guion.subtitulos?.modo, "frase");
  assert.equal(muestra.guion.subtitulos?.palabras, 3);
  const palabrasPorSegundo = voz.trim().split(/\s+/).length / muestra.guion.escenas.reduce((n, e) => n + Number(e.dur), 0);
  assert.ok(palabrasPorSegundo >= 1.8 && palabrasPorSegundo <= 3, "duración prevista legible; el render la amplía con la voz real");
  assert.ok(voz.trim().split(/\s+/).length >= 95 && voz.trim().split(/\s+/).length <= 110);
  assert.equal(muestra.imagenes.length, 1);
  assert.match(muestra.imagenes[0].prompt, /no logos|no brand marks/i);
  assert.equal(muestra.guion.escenas[muestra.imagenes[0].escena - 1].formato, "imagen-fondo");
  assert.match(muestra.guion.escenas[2].voz ?? "", /resultado preliminar.*depende de las tareas/i);
  assert.match(muestra.textoPost, /evaluación preliminar de Evalua Labs \(empresa ficticia\) citada por Laboratorio Ficticio/);
  assert.match(muestra.guion.escenas[3].voz ?? "", /muestra el flujo/);
  const resultado = validarPlan({ titulo: muestra.titulo, guion: muestra.guion, imagenes: muestra.imagenes, musica: { genero: "corporativo", energia: "baja", descripcion: "soft instrumental, no vocals" } }, { cat: catalogo(resolve("media/video")), reglas: true, imagenesDisponibles: true });
  assert.equal(resultado.ok, true, resultado.errores.join(" "));
});

test("los respaldos no narran ni muestran una atribución a fuente externa", () => {
  const d = direccionSegura({ datos: "La capacidad anunciada es hasta 3×. El resultado debe probarse." }, catalogo(resolve("media/video")));
  const h = historiaSegura({ premisa: "Una persona explica una idea. Otra pregunta por el resultado." }, catalogo(resolve("media/video")));
  assert.doesNotMatch(lineasDeVoz(d.guion).join(" "), /revisa la fuente|fuente original/i);
  assert.doesNotMatch(JSON.stringify(d.guion), /Revisa la fuente/);
  assert.doesNotMatch(lineasDeVoz(h.guion).join(" "), /revisa la fuente|fuente original/i);
});

test("el enfoque técnico evita la historia del 20-11 y el plan histórico queda igual sin enfoque", () => {
  const fecha = "2026-11-20";
  assert.equal(planDelDia({ fecha }).tipo, "historia-personajes");
  const tecnico = planDelDia({ fecha, enfoque: "tecnico" });
  assert.equal(tecnico.tipo, "explicacion-terminal");
  assert.equal(tecnico.operacion, "video");
  assert.ok(["noticia-imagenes", "explicacion-terminal", "antes-despues", "dato-atmosfera"].includes(tecnico.tipo));
  assert.notEqual(tecnico.tipo, "historia-personajes");
});
