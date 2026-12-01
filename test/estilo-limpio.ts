/**
 * Estilo «limpio» (2026-11-22): diorama de cartulina del kit PK (PK.estilo("limpio")), monitos de construcción «cartulina», curvas con nombre (GSAP/Lenis
 * reimplementadas), subtítulos en tarjetas y el paso del estilo global del Director de arte / la producción al animador.
 *  1. Sin navegador: contratos puros (curvas, línea de tiempo, escalonado, franjas, fondos, contador, smear, aplaste, plano, rig cartulina, guion, animador, biblia, skill).
 *  2. Con el Chrome del motor: los 3 ejemplos de la muestra y el de la skill pasan la caja con las zonas del estilo, dentro del tope por cuadro y deterministas.
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as fs from "node:fs";
import * as path from "node:path";
import * as PK from "../media/video/pradera-kit.js";
import * as SIM from "../media/video/pradera-simulacion.js";
import { catalogo, validarGuion, compilarGuion, SUBTITULO_ESTILOS, TARJETAS_MAX_PALABRAS, ESTILOS_VISUALES, type Guion } from "../src/runner/guion";
import { zonasDeValidacion, zonasDeAspecto, textoEstiloLimpio, promptUsuarioSimulacion, animarEscenas, abrirValidador, estiloVisualDe, pedidoDeSpec, LIMPIO_ZOCALO, type PedidoSimulacion, type ResultadoSimulacion } from "../src/runner/simulacion";
import { validarArte } from "../src/runner/produccion/biblia";
import { specAnimador } from "../src/runner/produccion/produccion";
import { parseSkill } from "../src/agent/skills";
import type { PlanDireccion } from "../src/runner/director";

const K = PK as unknown as Record<string, any>, L = K.limpio as Record<string, any>;
const raiz = process.cwd(), cat = catalogo(path.join(raiz, "media", "video"));
const ejemplo = (n: string) => fs.readFileSync(path.join(raiz, "examples", "kit-animacion", n + ".js"), "utf8");

/** Lienzo falso: registra las llamadas (nombre + números redondeados) y acepta cualquier propiedad. */
function lienzo() {
  const log: string[] = [], props: Record<string, unknown> = {};
  const obj: Record<string, unknown> = {
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: (s: string) => ({ width: String(s).length * 10 }),
    createLinearGradient: () => ({ addColorStop() { /* nada */ } }), createRadialGradient: () => ({ addColorStop() { /* nada */ } }), createPattern: () => null,
  };
  const ctx = new Proxy(obj, {
    get: (o, k: string) => k in o ? o[k] : k in props ? props[k] : (...a: unknown[]) => { log.push(k + "(" + a.map(x => typeof x === "number" ? (Number.isFinite(x) ? Math.round(x * 10) / 10 : "NaN") : typeof x).join(",") + ")"); },
    set: (_o, k: string, v) => { props[k] = v; return true; },
  });
  return { ctx, log };
}
const cuadro = (t: number) => { const l = lienzo(); K.cuadro(l.ctx, t, 1080, 1920, {}); return l; };

test("curvas con nombre (GSAP/Lenis reimplementadas): valores conocidos, bordes 0→1, in/out/inOut y error claro", () => {
  const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e;
  assert.ok(near(K.ez("power2.out")(0.5), 1 - Math.pow(0.5, 3)), "power2 = cúbica");
  assert.ok(near(K.ez("power1.in")(0.5), 0.25) && near(K.ez("power2.inOut")(0.25), 0.0625));
  const b = K.ez("back.out(1.6)"); assert.ok(near(b(0.5), 1 + 2.6 * -0.125 + 1.6 * 0.25), "back.out(1.6) en 0,5"); assert.ok(Math.max(...[0.6, 0.7, 0.8].map(b)) > 1.03, "sobrepasa");
  assert.ok(near(K.ez("expo.out")(0.3), 1 - Math.pow(2, -3)), "expo.out"); assert.ok(near(K.EZ.lenis(0.3), Math.min(1, 1.001 - Math.pow(2, -3))), "curva por defecto de Lenis");
  for (const n of ["power1.out", "power3.inOut", "power4.in", "back.out(1.6)", "back.inOut", "expo.out", "expo.inOut", "circ.out", "sine.inOut", "elastic.out(1, 0.3)", "bounce.out", "none", "lenis", "io"]) {
    const f = K.ez(n); assert.ok(near(f(0), 0, 1e-3), `${n}(0)`); assert.ok(near(f(1), 1, 2e-3), `${n}(1)`);
  }
  assert.equal(K.ez("io"), K.EZ.io, "una clave de PK.EZ se devuelve tal cual"); assert.equal(K.ez("power2.out"), K.ez("power2.out"), "caché");
  assert.throws(() => K.ez("rebotin.out"), /Curva desconocida/);
  assert.equal(K.EZ.entrada, K.ez("back.out(1.6)")); assert.equal(K.EZ.contador, K.EZ.lenis);
});

test("escalonado (stagger) y línea de tiempo con parámetro de posición; amortiguar en forma cerrada", () => {
  assert.ok(Math.abs(K.escalonar(3, 6) - 0.21) < 1e-9, "dominó de 70 ms por defecto");
  assert.equal(K.escalonar(0, 5, { desde: "fin", cada: 0.1 }), 0.4); assert.equal(K.escalonar(2, 5, { desde: "centro", cada: 0.1 }), 0); assert.equal(K.escalonar(4, 5, { total: 1 }), 1);
  const tl = K.linea({ d: 0.4, ez: "back.out(1.6)" }).a("a").a("b", { d: 0.6 }, "<0.07").a("c", {}, "+=0.3").a("d", { d: 0.2 }, "b+=0.1").a("e", {}, 2.5).a("f", {}, ">-0.1");
  const t = (n: string) => Math.round(tl.t(n) * 1000) / 1000;
  assert.deepEqual(["a", "b", "c", "d", "e", "f"].map(t), [0, 0.07, 0.97, 0.17, 2.5, 2.8]); assert.equal(Math.round(tl.dur() * 1000) / 1000, 3.2);
  assert.equal(tl.p("a", -1), 0); assert.ok(Math.abs(tl.p("a", 10) - 1) < 1e-3); assert.ok(tl.p("b", 0.4) > 0 && tl.p("b", 0.4) < 1.2);
  assert.throws(() => K.linea().a("x", {}, "nadie+=1"), /Posición desconocida/);
  assert.equal(K.amortiguar(0, 10, 6, 0), 0); assert.ok(Math.abs(K.amortiguar(0, 10, 6, 5) - 10) < 1e-6); assert.ok(K.amortiguar(0, 10, 6, 0.1) > 4);
});

test("PK.estilo(\"limpio\"): 3 franjas fijas (56,25 · 5 · 38,75 %: r7 sube el subtítulo 120 px), fondos de un color por capítulo con sus 2 tonos en el mismo tramo, paleta de la ficha", () => {
  assert.equal(K.estilo("limpio"), L); assert.equal(K.ESTILOS.limpio, L); assert.throws(() => K.estilo("barroco"), /Estilo desconocido del kit/);
  cuadro(0); const F = L.franjas();
  assert.deepEqual([F.escena.y1, F.piso.y0, F.piso.y1, F.subtitulos.y1], [1080, 1080, 1176, 1920]); assert.ok(F.suelo > F.piso.y0 && F.suelo < F.piso.y1);
  assert.equal(F.escena.y1 % 20, 0, "el borde del piso cae en una celda de 20 px (la regla de composición lo lee como franja, no como pieza cortada)");
  const rgb = (c: string) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  for (const [nombre, [a, b]] of Object.entries(L.FONDOS as Record<string, [string, string]>)) assert.deepEqual(rgb(a).map(v => v >> 5), rgb(b).map(v => v >> 5), `${nombre}: los 2 tonos en el mismo tramo de 32`);
  assert.ok((L.ORDEN as string[]).every(n => L.FONDOS[n]) && L.ORDEN.length >= 6);
  for (const k of ["madera", "crema", "coral", "rosa", "dorado", "naranja", "petroleo", "lavanda", "rojo"]) assert.match(L.PAL[k], /^#[0-9a-f]{6}$/, k);
  assert.equal(L.PAL.madera, LIMPIO_ZOCALO, "la caja revisa el subtítulo contra el mismo color del zócalo");
  const { log } = cuadro(1); L.escenario("rosa"); L.escenario("#336699"); L.escenario(["#111111", "#222222"], { tipo: "puntos" }); L.acabado(); assert.ok(log.length > 50 && !log.some(x => x.includes("NaN")));
});

test("piezas del estilo: contador expo-out con pop y formatos, cartel que cae con sobrepaso, smear de 2 cuadros, aplaste con volumen, plano con pose quieta", () => {
  const val = (t: number, o: object = {}) => { cuadro(t); return L.contador("x", 0, 100, { t0: 1, d: 1, ...o }); };
  assert.equal(val(0.5).caja, null, "antes de entrar no se dibuja"); assert.ok(val(1.5).valor > 90, "expo-out: a mitad de tiempo ya va sobre 90 %"); assert.equal(val(2.1).valor, 100);
  assert.equal(val(3, { formato: "%" }).texto, "100 %"); assert.equal(val(3, { formato: "x" }).texto, "x100"); assert.equal(val(3, { formato: "n/m", total: 3 }).texto, "100/3");
  cuadro(0.05); assert.equal(L.cartel("hola", 540, 300, { t0: 0.1 }), null); cuadro(0.3); const c1 = L.cartel("hola", 540, 300, { t0: 0.1 }); cuadro(2); const c2 = L.cartel("hola", 540, 300, { t0: 0.1 });
  assert.ok(c1.y > 300, "back.out: pasa de largo antes de asentarse"); assert.ok(Math.abs(c2.y - 300) < 1);
  const sm = (t: number) => { cuadro(t); return L.smear(500, 500, 100, 1); };
  assert.deepEqual([sm(0.99), sm(1), sm(1 + 1 / 30), sm(1 + 2 / 30)], [false, true, true, false], "estrella blanca de 2 cuadros");
  cuadro(0.95); const est = L.aplaste(1); cuadro(1); const ap = L.aplaste(1); cuadro(2); const fin = L.aplaste(1);
  assert.ok(est.sy > 1 && ap.sy < 0.8 && fin.sy === 1, "estira antes, aplasta en el golpe, vuelve"); assert.ok(Math.abs(ap.sx * ap.sy - 1) < 1e-9, "conserva el volumen");
  cuadro(3.2); const p = L.plano([0, 3.4], { hold: 0.45 }); assert.equal(p.i, 0); assert.ok(p.quieto && Math.abs(p.pose - 2.95) < 1e-9, "pose congelada 0,45 s antes del corte");
  cuadro(3.5); assert.equal(L.plano([0, 3.4]).i, 1);
  cuadro(0.9); assert.equal(L.estrellitas(500, 500, 80, 1), false); cuadro(1.1); assert.equal(L.estrellitas(500, 500, 80, 1), true);
});

test("rig «cartulina»: cada diseño × acción × accesorio dibuja finito, pies en el piso, caja de buen tamaño, determinista y distinto del monito plano", () => {
  const ACC = [undefined, "lentes", "sombrero", "audifonos", "lazo", "gorro", "ninguno"];
  for (const id of Object.keys(K.PERSONAJES)) for (const ac of K.ACCIONES) for (const acc of ACC) {
    const { ctx, log } = lienzo(); K.cuadro(ctx, 1.3, 1080, 1920);
    const r = L.monito(id, { accesorio: acc }).en(500, 1500).tam(400).mira(-1).accion(ac, 0.7, { a: [200, 1200], objeto: [420, 1460], texto: "hola" }).dibujar();
    assert.ok(!log.some(l => l.includes("NaN")), `${id}/${ac}/${acc}: NaN`);
    for (const q of [r.manoFrente, r.manoFondo, r.cabeza, ...r.pies]) assert.ok(Number.isFinite(q[0]) && Number.isFinite(q[1]), `${id}/${ac}`);
    assert.ok(r.pies.every((q: number[]) => q[1] <= 1500 + 1e-6), `${id}/${ac}: pie bajo el piso`); assert.ok(r.caja.w > 150 && r.caja.h > 150, `${id}/${ac}: caja ${JSON.stringify(r.caja)}`);
  }
  const dib = (t: number, estilo = "cartulina") => { const { ctx, log } = lienzo(); K.cuadro(ctx, t, 1080, 1920); K.personaje("monito-b", { estilo }).en(500, 1500).tam(400).accion("celebrar", t).dibujar(); return log.join(";"); };
  assert.equal(dib(1.1), dib(1.1)); assert.notEqual(dib(1.1), dib(1.25)); assert.notEqual(dib(1.1), dib(1.1, "plano"));
  const m = K.personaje("nico").cartulina({ accesorio: "audifonos" }); assert.equal(m.estilo, "cartulina"); assert.equal(m.acc, "audifonos"); assert.equal(m.cartulina(false).estilo, "plano");
  // celebrar levanta los bracitos por sobre el cuerpo; en reposo salen hacia el lado
  const brazo = (ac: string) => { const { ctx } = lienzo(); K.cuadro(ctx, 0, 1080, 1920); return L.monito("nico").en(500, 1500).tam(400).accion(ac, 0.5).dibujar(); };
  const q = brazo("quieto"), c = brazo("celebrar"); assert.ok(c.manoFrente[1] < q.manoFrente[1] - 30, `celebrar sube la mano (${c.manoFrente[1]} vs ${q.manoFrente[1]})`);
});

test("subtítulos en tarjetas: estilo válido, hasta 6 palabras por frase (3 por renglón), el estilo limpio los pide solo y la página los dibuja", () => {
  assert.ok((SUBTITULO_ESTILOS as readonly string[]).includes("tarjetas")); assert.equal(TARJETAS_MAX_PALABRAS, 6);
  const g = (sub: Guion["subtitulos"], estilo = "neon"): unknown => ({ version: 1, aspecto: "9:16", estilo, subtitulos: sub, escenas: [{ formato: "bloque", dur: "auto", datos: { texto: "Hola" }, voz: "La lupa busca lo importante entre todas las fichas del documento y encuentra la *respuesta* clarita." }] });
  assert.ok(validarGuion(g({ modo: "frase", estilo: "tarjetas", palabras: 6 }), cat).ok); assert.ok(!validarGuion(g({ modo: "frase", estilo: "cinetico", palabras: 6 }), cat).ok, "los demás estilos siguen en 2-4");
  const c = compilarGuion(validarGuion(g({ modo: "frase" }, "limpio"), cat).guion!, { cat, vozSeg: [6] });
  assert.equal(c.subtitulos.estilo, "tarjetas", "el estilo limpio trae sus tarjetas"); const fr = c.escenas[0].frases!;
  assert.ok(fr.every(f => f.palabras.length <= 6) && fr.some(f => f.palabras.length > 3), JSON.stringify(fr.map(f => f.texto)));
  assert.ok(fr.every(f => typeof f.clave === "number") && fr.some(f => f.palabras[f.clave!].palabra.startsWith("respuesta")), "la palabra *clave* va marcada");
  assert.equal(compilarGuion(validarGuion(g({ modo: "frase", estilo: "caja" }), cat).guion!, { cat }).subtitulos.estilo, "caja", "un estilo pedido manda");
  const html = fs.readFileSync(path.join(raiz, "media", "video", "escenas", "guion.html"), "utf8");
  assert.match(html, /function capsTarjetas\(/); assert.match(html, /sub\.estilo === "tarjetas"\) \{ capsTarjetas/); assert.match(html, /altoTarjetas\(L\)/);
  const est = cat.estilos.limpio; assert.equal(est.subtitulos, "tarjetas"); assert.equal((est.fondo as { tipo: string }).tipo, "diorama");
  assert.match(fs.readFileSync(path.join(raiz, "media", "video", "pradera-estilos.js"), "utf8"), /bg\.tipo === "diorama"/);
});

test("estilo global → animador: el pedido lleva visual «limpio», la caja revisa solo el subtítulo contra la madera y el texto va dentro del dibujo", async () => {
  assert.deepEqual([...ESTILOS_VISUALES], ["limpio"]); assert.equal(estiloVisualDe({ estilo: "limpio" }), "limpio"); assert.equal(estiloVisualDe({ estilo: "neon" }), undefined);
  const z = zonasDeAspecto("9:16", "generico"), zonas = { texto: z.texto, subtitulos: z.subtitulos };
  const n = zonasDeValidacion({ zonas, paleta: { fondo: "#000000" } }), l = zonasDeValidacion({ zonas, paleta: { fondo: "#000000" }, visual: "limpio" });
  assert.equal(n.zonaLibre!.length, 2); assert.equal(l.zonaLibre!.length, 1); assert.equal(l.zonaLibre![0].y, z.subtitulos.y); assert.equal(l.paleta!.fondo, LIMPIO_ZOCALO);
  assert.ok(l.zonaLibre![0].y >= 1180, "la franja del subtítulo empieza en el piso (no pisa la escena)");
  const txt = textoEstiloLimpio({ escena: 2, totalEscenas: 3, capa: { tipo: "rotulo", texto: "La lupa *busca*" } });
  assert.match(txt, /PK\.estilo\("limpio"\)/); assert.match(txt, /L\.capitulo\(2, 3, "La lupa busca"/); assert.match(txt, /L\.ORDEN\[1\]/);
  for (const m of txt.matchAll(/\bL\.([a-zA-Z]+)/g)) assert.ok(m[1] in L, `el texto nombra L.${m[1]} que no existe`);
  assert.match(promptUsuarioSimulacion({ idea: "x", visual: "limpio", escena: 1 }), /ESTILO VISUAL «limpio»/); assert.doesNotMatch(promptUsuarioSimulacion({ idea: "x" }), /ESTILO VISUAL/);
  assert.equal(pedidoDeSpec({ sujetos: "lupa", accion: "busca", visual: "limpio" }).visual, "limpio");
  // guion con estilo limpio: animarEscenas pasa visual y total; la escena animada no lleva rótulo encima (el cartel va dentro del dibujo)
  const plan: PlanDireccion = { titulo: "x", imagenes: [], musica: { genero: "lofi", energia: "media", descripcion: "" }, guion: validarGuion({ version: 1, aspecto: "9:16", estilo: "limpio", escenas: [
    { formato: "bloque", dur: 3, datos: { texto: "Tu documento *entra*" } }, { formato: "bloque", dur: 3, datos: { texto: "La lupa *busca*" } }, { formato: "cta", dur: 3, datos: { texto: "Prueba", accion: "Ver" } }] }, cat).guion! } as PlanDireccion;
  const pedidos: PedidoSimulacion[] = [], acc = (s: string) => ({ sujeto: s, que_hace: `${s} se mueve`, momento_clave: "llega", estilo: "2d" as const });
  const r = await animarEscenas(plan, [acc("documento"), acc("lupa"), acc("boton")], async q => { pedidos.push(q); return { ok: true, codigo: ejemplo("limpio-1-entra"), errores: [], llamadas: 1, rechazos: [] } as ResultadoSimulacion; }, { cat });
  assert.deepEqual(r.animadas, [1, 2]); assert.ok(pedidos.every(q => q.visual === "limpio" && q.totalEscenas === 3));
  const d = plan.guion.escenas[0].datos as Record<string, unknown>; assert.equal(d.rotulo, undefined); assert.equal(plan.guion.escenas[0].formato, "simulacion");
});

test("producción: «arte.visual» limpio se valida y llega al spec del animador", () => {
  const h = { logline: "x", tesis: { texto: "x", fuentes: [1] }, gancho: "x", arco: { inicio: "a", giro: "b", cierre: "c" }, reparto: [{ id: "lupa", nombre: "Lupa", tipo: "objeto", rol: "busca", descripcion: "una lupa" }], afirmaciones: [] };
  const s = { escenas: [{ n: 1, beat: "gancho", duracion: 3, lugar: "mesa", sujetos: ["lupa"], accion: "la lupa busca", interaccion: "", voz: { quien: "narrador", texto: "La lupa busca." } }] };
  const arte = (extra: object) => ({ estilo: "2d", paleta: ["#296678", "#f3e9d4", "#d77556"], personajes: [{ id: "lupa", diseno: "aro dorado redondo de cartulina con mango", ancla: ["mango de madera", "aro dorado"], color: "#e8bd48" }], mundo: { nombre: "mesa", descripcion: "una mesa de madera clara" }, lugares: [{ lugar: "mesa", fondo: "interior" }], tecnicas: [{ escena: 1, elementos: [{ elemento: "lupa", tecnica: "kit", motivo: "es barata y se anima" }] }], ...extra });
  const ok = validarArte(arte({ visual: "limpio" }), h as never, s as never); assert.ok(ok.ok, ok.errores.join(" | ")); assert.equal(ok.valor!.visual, "limpio");
  assert.ok(validarArte(arte({}), h as never, s as never).ok && validarArte(arte({}), h as never, s as never).valor!.visual === undefined, "sin visual sigue igual");
  assert.match(validarArte(arte({ visual: "neon" }), h as never, s as never).errores.join(" "), /«visual»/);
  const spec = specAnimador({ escena: 1, sujetos: [], accion: "busca", interaccion: "", estilo: "2d", visual: "limpio", paleta: ["#296678"], tecnicas: [], duracion: 3, aspecto: "9:16", contexto: { logline: "x" }, lugar: { texto: "mesa", fondo: "interior" },
    camara: { plano: "general", lente: "normal", movimiento: "fijo", motivo: "x", luz: { clave: "alta", direccion: "frontal", sombras: "suaves", color: "neutra" } } } as never);
  assert.equal(spec.visual, "limpio");
});

test("skill animacion-estilo-limpio (técnica «estilo-limpio»): frontmatter, ≤ 4.200 caracteres, cada PK.x y L.x existe; el Director de arte la conoce", () => {
  const txt = fs.readFileSync(path.join(raiz, "skills", "animacion-estilo-limpio.md"), "utf8"), sk = parseSkill("animacion-estilo-limpio", txt, "pradera");
  assert.ok(sk.name && sk.description.length > 40 && sk.triggers.length >= 3 && sk.triggers.includes("estilo limpio")); assert.ok(sk.body.length <= 4200, String(sk.body.length));
  for (const m of txt.matchAll(/PK\.([a-zA-Z0-9]+)(?:\.([a-zA-Z0-9]+))?/g)) { const v = K[m[1]]; assert.ok(v !== undefined, `PK.${m[1]}`); if (m[2] && typeof v === "object" && !/^[A-Z]/.test(m[2])) assert.ok(m[2] in v, `PK.${m[1]}.${m[2]}`); }
  for (const m of txt.matchAll(/\bL\.([a-zA-Z]+)/g)) assert.ok(m[1] in L, `L.${m[1]}`);
  assert.equal(SIM.prechequeo(txt.match(/```js\r?\n([\s\S]*?)```/)![1]).length, 0, "el ejemplo pasa el pre-chequeo de la caja");
  assert.match(fs.readFileSync(path.join(raiz, "skills", "direccion-de-arte.md"), "utf8"), /"estilo": "limpio"/);
  for (const n of ["limpio-1-entra", "limpio-2-busca", "limpio-3-sale"]) { const c = ejemplo(n); assert.deepEqual(SIM.prechequeo(c), [], n); assert.ok(c.length < SIM.LIMITES.maxCaracteres * 0.6, `${n}: ${c.length}`); }
});

test("caja real (Chrome): la muestra (3 escenas) y el ejemplo de la skill pasan la caja con las zonas del estilo limpio, dentro del tope y con movimiento", async () => {
  const v = await abrirValidador(), z = zonasDeAspecto("9:16", "generico"), zv = zonasDeValidacion({ zonas: { texto: z.texto, subtitulos: z.subtitulos }, paleta: cat.estilos.limpio.paleta, visual: "limpio" });
  const skill = fs.readFileSync(path.join(raiz, "skills", "animacion-estilo-limpio.md"), "utf8").match(/```js\r?\n([\s\S]*?)```/)![1];
  try {
    for (const [n, codigo] of [["limpio-1-entra", ejemplo("limpio-1-entra")], ["limpio-2-busca", ejemplo("limpio-2-busca")], ["limpio-3-sale", ejemplo("limpio-3-sale")], ["skill", skill]] as const) {
      const r = await v.validar({ codigo, estilo: "2d", len: n === "skill" ? 3 : 3.4, semilla: 7, ...zv });
      assert.equal(r.ok, true, `${n}: ${r.errores.join(" | ")}`); assert.ok(Math.max(...r.medidas.ms) <= SIM.LIMITES.msCuadro, `${n}: ${r.medidas.ms}`);
      assert.ok((r.medidas.movimiento ?? 0) >= 0.6, `${n}: se mueve en ${r.medidas.movimiento}`); assert.ok((r.medidas.zona?.[0] ?? 1) <= 0.3, `${n}: subtítulo ocupado ${r.medidas.zona}`);
    }
    // determinismo: lo prueba el lienzo falso (mismo t = mismas llamadas). Los píxeles de la caja con sombras difusas y grano NO son idénticos entre cajas
    // (pasa igual con examples/kit-animacion/papel-sobre-imagen.js, previo a este estilo: 2026-11-22); aquí solo se exige que cuadros distintos difieran.
    const a = await v.cuadros({ codigo: ejemplo("limpio-2-busca"), estilo: "2d", len: 3.4, semilla: 7 }, [0.2, 1.4, 2.6]);
    assert.notEqual(a[1], a[2]);
  } finally { await v.cerrar(); }
});
