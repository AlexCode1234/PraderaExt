import { strict as assert } from "node:assert";
import { test } from "node:test";
import { destinoPersonal, huellaUrl, leerPasosPersonales, validarLectura } from "../src/runner/lecturaPersonal";
import { validarBrowser, validarPasosPersonales } from "../src/runner/navegadorReglas";
import { VerificacionWeb, runWeb } from "../src/runner/office";

import { alArrancar, cumplirObjetivo, metaNueva, type ObjetivoDeps } from "../src/agent/objetivo";
import type { GoalPersona } from "../src/types";

const url = "https://www.example.org/tendencias?q=libros";
const html = '<main><h2>Historias</h2><a href="https://www.example.org/video/7">Episodio siete</a></main>';
const pasos = [{ op:"abrir", url }, { op:"leer", como:"atributo", selector:"a[href]", attr:"href", guardar:"video" }];

test("sin perfil, la tarjeta comparte la página solicitada y lee el mismo campo de salida", async () => {
  assert.equal(validarBrowser({pasos}, "Bruno"), null);
  assert.equal(destinoPersonal({pasos}), url);
  const d = validarLectura({url:url+"#reproductor",titulo:"Historias",html}, url);
  const r = await leerPasosPersonales(d,pasos);
  assert.equal(r.datos, "https://www.example.org/video/7");
  assert.equal(r.lecturas.video, r.datos);
});

test("el pedido se liga a la página y a su consulta", () => {
  for(const otro of [url+"&pagina=2",url.replace("example.org","otro.org")])
    assert.throws(()=>validarLectura({url:otro,titulo:"",html},url));
  assert.equal(huellaUrl(url+"#otro"),huellaUrl(url));
  assert.throws(()=>destinoPersonal({pasos,dominios:["otro.org"]}));
});

test("un perfil personal comparte lecturas y espera ante la verificación", () => {
  assert.match(validarPasosPersonales([{op:"abrir",url},{op:"clic",selector:"button"}])!,/perfil/);
  assert.throws(()=>validarLectura({url,titulo:"TikTok",html:"<p>Verify that you are human</p>"},url),/verificación/);
});

test("una tarjeta Web que encuentra un CAPTCHA corta antes de buscar feeds o repetir el acceso", async t => {
  let llamadas=0;
  t.mock.method(globalThis, "fetch", async () => {
    llamadas++;
    return new Response('<html><link rel="alternate" type="application/rss+xml" href="/rss"><h1>Are you human?</h1></html>');
  });
  await assert.rejects(runWeb({id:"tiktok",kind:"web",title:"Tendencias",op:"articles",url}),VerificacionWeb);
  assert.equal(llamadas,1);
});

test("el objetivo espera sin llamar al modelo y reanuda exactamente el punto guardado al compartir", async () => {
  const goal = metaNueva({ text: "Leer tendencias", modo:"autonomo", maxVueltas:1 });
  goal.vueltas = [{ n:1, at:new Date().toISOString(), plan:"Leer", ejecutada:false, veredicto:"pendiente", aprobada:true }];
  const p: GoalPersona = {tipo:"pestana", perfil:"", host:"www.example.org", solicitud:huellaUrl(url)};
  let persona: GoalPersona | undefined = p, entregada=false;
  const puntos: Array<string | undefined> = [];
  const deps = {
    contrato: async () => "", secretos: () => [], guardar: () => {},
    preguntar: async () => { throw new Error("No debe gastar una llamada al modelo."); },
    plantillaActual: () => ({ schema:"pradera.flow/1", id:"bruno", name:"Lectura", version:1, steps:[{ id:"leer", kind:"browser", title:"Leer", pasos }] }),
    codigoSinAprobar: () => [], necesitaPersona: () => persona, lecturaDisponible: () => entregada,
    ejecutar: async (punto?: string) => { puntos.push(punto); return {id:"solo-esta-ejecucion", ok:!!punto, steps:[{id:"leer", title:"Leer", kind:"browser", status:punto ? "ok" : "error", error:punto ? undefined : "Esperando lectura"}], retomable:!punto, ms:1}; },
    cancelarEjecucion: () => {},
  } as unknown as ObjetivoDeps;
  const g = await cumplirObjetivo({botId:"bruno-unit",goal},deps);
  assert.equal(g.esperaTipo,"navegador");
  assert.equal(g.puntoLectura,"solo-esta-ejecucion");
  const esperando = await cumplirObjetivo({botId:"bruno-unit",goal:g},deps);
  assert.equal(esperando.esperaTipo,"navegador");
  assert.deepEqual(puntos,[undefined]);
  entregada=true; persona=undefined;
  const final = await cumplirObjetivo({botId:"bruno-unit", goal:esperando},deps);
  assert.deepEqual(puntos,[undefined,"solo-esta-ejecucion"]);
  assert.equal(final.puntoLectura,undefined);
});

test("si el IDE se cierra durante un efecto, el reinicio no repite esa vuelta", () => {
  const goal = metaNueva({ text:"Procesar lectura", modo:"autonomo", seguirAlAbrir:true });
  goal.estado = "trabajando";
  goal.vueltas = [{ n:1, at:new Date().toISOString(), plan:"Enviar", ejecutada:true, veredicto:"pendiente" }];
  const r = alArrancar(goal);
  assert.equal(r.reanudar,false);
  assert.equal(r.goal.estado,"detenido");
  assert.equal(r.goal.vueltas[0].veredicto,"detenido");
});
