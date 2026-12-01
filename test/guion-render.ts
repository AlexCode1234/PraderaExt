import { test } from "node:test";
import { strict as assert } from "node:assert";
import { guionParaRender } from "../src/runner/guionRender";
import { guionDeTarjeta, compilarGuion } from "../src/runner/guion";

const guion = { estilo: "neon", escenas: [{ formato: "bloque", datos: { texto: "Una historia original" }, voz: "Una historia original", dur: "auto" }] };
const director = { titulo: "Una historia", guion, imagenes: [], segura: true, intentos: 3, avisos: ["Dirección segura"] };

test("Bruno puede renderizar la salida completa del Director o su guion, en objeto y JSON", () => {
  for (const raw of [guion, director, JSON.stringify(guion), JSON.stringify(director)]) {
    const g = guionParaRender({ guion: raw });
    assert.equal(g.escenas[0].voz, guion.escenas[0].voz);
    assert.ok(compilarGuion(g).total > 0);
  }
  assert.deepEqual(guionDeTarjeta({guion: director}), guionDeTarjeta({guion}));
  assert.deepEqual(director.guion, guion);
});

test("el mismo contrato funciona desde params.guion y conserva el modo formato", () => {
  for (const params of [{guion: director}, JSON.stringify({guion: director})]) {
    assert.equal(guionParaRender({params}).escenas[0].datos.texto, "Una historia original");
  }
  assert.equal(guionParaRender({formato:"bloque",datos:{texto:"Creado por formato"}}).escenas[0].datos.texto,"Creado por formato");
});

test("las imágenes del Director y las explícitas se aplican sin modificar la entrada", () => {
  const g = {...guion,escenas:[{formato:"imagen-fondo",datos:{texto:"Fondo",imagen:"__imagen-escena-1.png"},dur:"auto"}]};
  const d = {guion:g,imagenes:[{escena:1,archivo:"/tmp/director.png"}]};
  assert.equal(guionParaRender({guion:d}).escenas[0].datos.imagen,"/tmp/director.png");
  assert.equal(guionParaRender({guion:JSON.stringify(d),imagenes:JSON.stringify([{escena:1,archivo:"/tmp/explicita.png"}])}).escenas[0].datos.imagen,"/tmp/explicita.png");
  assert.equal(guionParaRender({guion:d,imagenes:[]}).escenas[0].datos.imagen,undefined);
  assert.equal(g.escenas[0].datos.imagen,"__imagen-escena-1.png");
});

test("los guiones incompletos se rechazan con un mensaje legible antes del recorrido", () => {
  for (const raw of [{}, {guion:{}}, {guion:null}, {estilo:"neon",escenas:null}, {guion:{...guion,escenas:[null]}}]) {
    assert.throws(()=>guionParaRender({guion:raw}),e=>e instanceof Error && /guion|escena/i.test(e.message) && !/forEach|Cannot read/.test(e.message));
  }
});
