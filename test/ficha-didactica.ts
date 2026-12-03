import { strict as assert } from "node:assert";
import { test } from "node:test";
import { componerFicha, parsearPatron, validarCoherencia, ESCALAS_LAMINA } from "../src/runner/fichaDidactica";

const duna = {temaVisual:"Patrón con openCypher", preguntaVisual:"¿Quién leyó el libro Duna?", origenVisual:"Ana", relacionVisual:"LEYO", destinoVisual:"libro: Duna",
  muestraVisual:"MATCH (persona)-[:LEYO]->(libro {titulo: 'Duna'})\nRETURN persona", resultadoVisual:"Ana, si el grafo contiene esa relación"};
const sello = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAbMAAABuCAYAAABEHgxFAAAAAXNSR0IArs4c6QAAAA1JREFUeJxjYGBg+A8AAQQBAHAgZQsAAAAASUVORK5CYII=", "base64");

test("parsearPatron: nodos con etiqueta y propiedades, dirección y RETURN", () => {
  const p = parsearPatron("MATCH (persona:Persona)-[:LEYO]->(libro {titulo: 'Duna'}) RETURN persona.nombre")!;
  assert.deepEqual(p.nodos[0], {var:"persona", etiqueta:"Persona", props:[]});
  assert.deepEqual(p.nodos[1], {var:"libro", props:[{clave:"titulo", valor:"'Duna'"}]});
  assert.equal(p.rel, "LEYO"); assert.equal(p.dir, "->");
  assert.deepEqual(p.retorno, ["persona", "nombre"]); assert.deepEqual(p.accesos, ["nombre"]);
  assert.equal(parsearPatron("MATCH (a)<-[:SIGUE]-(b) RETURN b")!.dir, "<-");
  assert.equal(parsearPatron("MATCH (a)-[:AMIGO]-(b) RETURN b")!.dir, "-");
  assert.equal(parsearPatron("MATCH (a)-[:X]->(b)-[:Y]->(c) RETURN c"), undefined); // dos saltos: sin diagrama fiel
  assert.equal(parsearPatron("SELECT * FROM libros WHERE titulo = 'Duna'"), undefined);
});

test("el diagrama sale del código: la incógnita lleva «?» y el nodo con propiedad la muestra", () => {
  const html = componerFicha(duna);
  assert.ok(html.includes('<div class="node unk"><b>persona ?</b></div>'));
  assert.ok(html.includes('<div class="node"><b>libro</b><code>titulo: &#39;Duna&#39;</code></div>') || html.includes("<code>titulo: 'Duna'</code>"));
  assert.ok(!html.includes("<b>Ana</b>"), "el nodo no revela la respuesta");
  assert.ok(html.includes("<span>LEYO</span>"));
  assert.ok(html.includes("MATCH (persona)-[:LEYO]-&gt;(libro {titulo: 'Duna'})\nRETURN persona"));
  assert.ok(componerFicha({...duna, origenVisual:"libro: Duna", destinoVisual:"Ana", muestraVisual:"MATCH (persona)<-[:LEYO]-(libro {titulo: 'Duna'})\nRETURN persona"}).includes('class="edge rev"'));
});

test("contexto: derivado del patrón sin inventar datos, o el que trae el modelo (≤110)", () => {
  assert.ok(componerFicha(duna).includes('<p class="ctx">Datos: Ana —LEYO→ Duna. La consulta devuelve persona.</p>'));
  assert.ok(componerFicha({...duna, contextoVisual:"Leyó el libro Duna."}).includes('<p class="ctx">Leyó el libro Duna.</p>'));
  assert.throws(() => componerFicha({...duna, contextoVisual:"x".repeat(111)}), /contextoVisual/);
  // sin origen/destino del modelo: «?» en vez de inventar el dato
  const {origenVisual:_o, destinoVisual:_d, relacionVisual:_r, ...sin} = duna;
  assert.ok(componerFicha({...sin, resultadoVisual:"La persona que leyó Duna"}).includes("Datos: ? —LEYO→ Duna."));
});

test("coherencia del resultado: bueno pasa; dato de entrada o nodo ajeno se rechaza", () => {
  assert.doesNotThrow(() => componerFicha(duna));
  assert.doesNotThrow(() => componerFicha({...duna, resultadoVisual:"La persona que leyó Duna"})); // nombra la variable devuelta
  assert.throws(() => componerFicha({...duna, resultadoVisual:"Duna"}), /no corresponde a la consulta.*persona.*Duna.*dato de entrada/);
  assert.throws(() => componerFicha({...duna, resultadoVisual:"Luis"}), /no corresponde a la consulta/);
  // caso «Ana» incoherente: RETURN devuelve el libro y el resultado nombra a Ana (dato del nodo que no se devuelve)
  const libro = {...duna, muestraVisual:"MATCH (persona {nombre: 'Ana'})-[:LEYO]->(libro)\nRETURN libro", resultadoVisual:"Ana", destinoVisual:"Duna", origenVisual:"Ana"};
  assert.throws(() => componerFicha(libro), /RETURN devuelve «libro».*«Ana».*dato de entrada/);
  assert.doesNotThrow(() => componerFicha({...libro, resultadoVisual:"El libro Duna"}));
  const p = parsearPatron("CREATE (a)-[:X]->(b)")!;
  assert.doesNotThrow(() => validarCoherencia(p, [{titulo:"a", subs:[], incognita:false}, {titulo:"b", subs:[], incognita:false}], "lo que sea")); // sin RETURN no hay qué contrastar
});

test("otro lenguaje: usa origen/relación/destino del modelo pero deben estar en el código", () => {
  const sql = {...duna, muestraVisual:"SELECT persona FROM leyo WHERE libro = 'Duna'", origenVisual:"persona", relacionVisual:"leyo", destinoVisual:"Duna"};
  const html = componerFicha(sql);
  assert.ok(html.includes('<div class="node"><b>persona</b></div>') && html.includes("<span>leyo</span>"));
  assert.throws(() => componerFicha({...sql, origenVisual:"Ana"}), /origenVisual.*no aparece en el código/);
  assert.throws(() => componerFicha({...sql, relacionVisual:""}), /relacionVisual/);
});

test("formato fijo 1080x1350, grilla de 72 px y ningún texto bajo 28 px en ninguna escala (28 = piso del bloque de código; el resto 30)", () => {
  for (const escala of ESCALAS_LAMINA) {
    const html = componerFicha(duna, {escala});
    assert.ok(html.includes("main{width:1080px;min-height:1350px;") && html.includes("body{margin:0;width:1080px"));
    assert.ok(html.includes("padding:72px 72px 72px"));
    const tamanos = [...html.matchAll(/font(?:-size)?:\s*(?:\d+\s+)?(\d+)px/g)].map(m => Number(m[1]));
    assert.ok(tamanos.length > 8 && Math.min(...tamanos) >= 28, `escala ${escala}: ${Math.min(...tamanos)}px`);
  }
});

test("marca dentro de la grilla: sin borde lila, sin negro ajeno, CSP con img-src data:", () => {
  assert.ok(!componerFicha(duna).includes("<footer"));
  const html = componerFicha(duna, {marca:{logoPng:sello, nombre:"TuCanal"}});
  assert.ok(html.includes("img-src data:") && html.includes('src="data:image/png;base64,'));
  assert.ok(html.includes("<span class=\"nombre\">TuCanal</span>"));
  assert.ok(html.includes("padding:72px 72px 72px") && html.includes(".avatar{position:relative;flex:none;width:72px;height:72px;border-radius:50%;overflow:hidden;background:#152e34}"));
  assert.ok(!/#11121f|#7c6bd6|border:[^;}]*#(?:8|9|a|b)[0-9a-f]{2}[c-f][0-9a-f]{2}/i.test(html), "ni el negro del pie viejo ni borde lila");
  assert.throws(() => componerFicha(duna, {marca:{logoPng:Buffer.from("no es png".repeat(5))}}), /PNG/);
});

test("escapa HTML de la entrada y exige los campos", () => {
  assert.ok(componerFicha({...duna, temaVisual:"<b>x</b>"}).includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.throws(() => componerFicha({...duna, resultadoVisual:""}), /resultadoVisual/);
  assert.ok(componerFicha(JSON.stringify({...duna, muestraVisual:"MATCH (persona)-[:LEYO]->(libro {titulo: 'Duna'})↵RETURN persona"})).includes("\nRETURN persona"));
});

// ---- 0.37.11: la comprobación de la lámina es una observación que vuelve al paso que la arma, no un freno
import { ObservacionLamina } from "../src/runner/fichaDidactica";
import { conVueltasDeLamina, indicacionLamina, MAX_VUELTAS_LAMINA } from "../src/runner/laminaVuelta";
const sqlMuestra = {temaVisual:"Unir tablas", preguntaVisual:"¿Quién compró?", origenVisual:"people + json", relacionVisual:"JOIN", destinoVisual:"orders",
  muestraVisual:"SELECT * FROM orders JOIN customers ON orders.cid = customers.id", resultadoVisual:"Una fila por pedido"};
test("lámina: lo que la comprobación observa es una ObservacionLamina y con sinComprobar dibuja igual (el caso real «people + json»)", () => {
  assert.throws(() => componerFicha(sqlMuestra), (e: unknown) => e instanceof ObservacionLamina && /«origenVisual» \(«people \+ json»\) no aparece en el código de la muestra/.test((e as Error).message));
  assert.match(componerFicha(sqlMuestra, {sinComprobar:true}), /<main/);
  assert.throws(() => componerFicha({...sqlMuestra, relacionVisual:""}, {sinComprobar:true}), /relacionVisual/);      // una falta real sigue siendo falla
});
test("lámina: la observación vuelve al paso que la arma hasta resolverse (dos vueltas) y la corrida no se detiene", async () => {
  const obs = "La lámina: «origenVisual» («people + json») no aparece en el código de la muestra"; let fallas = 2; const rehechas: Array<[string, number]> = [], log: string[] = [];
  const r = await conVueltasDeLamina({ esObservacion: e => e instanceof ObservacionLamina, aviso: l => log.push(l),
    intentar: async sin => { if (!sin && fallas-- > 0) throw new ObservacionLamina(obs); return "lamina.png"; }, rehacer: async (o, v) => { rehechas.push([o, v]); } });
  assert.deepEqual(r, { resultado: "lamina.png", vueltas: 2 }); assert.deepEqual(rehechas, [[obs, 1], [obs, 2]]); assert.equal(log.length, 2);
});
test("lámina: si persiste tras 4 vueltas la pieza llega a revisión con la observación visible (la lámina se dibuja igual)", async () => {
  const obs = "no aparece en el código"; let rehechas = 0, sinComprobar = 0;
  const r = await conVueltasDeLamina({ esObservacion: e => e instanceof ObservacionLamina, intentar: async sin => { if (sin) { sinComprobar++; return "igual.png"; } throw new ObservacionLamina(obs); }, rehacer: async () => { rehechas++; } });
  assert.equal(rehechas, MAX_VUELTAS_LAMINA); assert.equal(MAX_VUELTAS_LAMINA, 4); assert.equal(sinComprobar, 1);
  assert.deepEqual(r, { resultado: "igual.png", observacion: obs, vueltas: 4 });
});
test("lámina: una falla real (no una observación) sigue siendo falla, y la indicación nombra la vuelta y lo observado", async () => {
  await assert.rejects(() => conVueltasDeLamina({ esObservacion: e => e instanceof ObservacionLamina, intentar: async () => { throw new Error("Chrome no abre"); }, rehacer: async () => {} }), /Chrome no abre/);
  const t = indicacionLamina("X no aparece", 2); assert.match(t, /vuelta 2 de 4/); assert.match(t, /X no aparece/); assert.match(t, /origenVisual/);
});
