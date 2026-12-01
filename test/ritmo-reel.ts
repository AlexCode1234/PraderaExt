/**
 * Ritmo y lenguaje de reel (2026-11-21): sub-planos dentro de la escena, «toma-sostenida» en la hoja, tipografía cinética con la voz, transiciones
 * motivadas (portal, barrido con desenfoque, glitch) en el contrato del Director de cámara, mundos por escena (Director de arte) y mascota.
 * Lo puro corre sin navegador; lo que dibuja usa Chrome o Edge (se omite con un aviso si no hay).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { catalogo, validarGuion, compilarGuion, TRANSICIONES, type Guion } from "../src/runner/guion";
import { PD, TOMA_MAX_SEG, PLANOS_SIN, TRANSICIONES_MOTIVADAS, MUNDOS, tipoTransicion, validarMundo } from "../src/runner/direccion";
import { validarCamara, validarArte, validarGuionista, ensamblarPlan, promptSistemaCamara, promptSistemaArte } from "../src/runner/directorRoles";
import { armarMetricas } from "../src/runner/hoja";
import { rolDeFalla } from "../src/runner/director";
import { findBrowser, probeGuiones, VIDEO_LIBS } from "../src/runner/video";
import type { AnalisisPagina } from "../src/runner/video";

const cat = catalogo();
const navegador = !!findBrowser();
const base = (escenas: Guion["escenas"], extra: Partial<Guion> = {}): Guion => ({ version: 1, aspecto: "9:16", estilo: "neon", audio: { sfx: "off" }, subtitulos: { modo: "off" }, escenas, ...extra });

// ---------------------------------------------------------------- 1. sub-planos
test("sub-planos: una escena de más de 3 s se parte en planos contiguos de 1,6 a 3 s que cambian de encuadre o movimiento; corta, no", () => {
  assert.equal(PD.subPlanos(3, {}), null); assert.equal(PD.subPlanos(3.2, {}), null);
  assert.equal(PD.subPlanos(4.2, { camara: "paralaje" }), null, "con cámara del Director la toma se mueve: se parte desde 4,5 s"); assert.ok(PD.subPlanos(4.2, {}));
  for (const dur of [4.6, 5, 7.3, 9.8, 14]) for (const ritmo of ["calmo", "medio", "rapido"]) {
    const p = PD.subPlanos(dur, { ritmo, encuadre: "medio", camara: "paralaje", semilla: 4 })!;
    assert.ok(p.length >= 2, `${dur}s ${ritmo}: ${p.length} planos`);
    assert.equal(p[0].de, 0); assert.equal(p[p.length - 1].a, Math.round(dur * 1000) / 1000);
    p.forEach((x, i) => { assert.ok(x.a - x.de <= TOMA_MAX_SEG + 1e-6 && x.a - x.de >= 1.6, `${dur}s plano ${i}: ${x.a - x.de}`); if (i) { assert.equal(x.de, p[i - 1].a); assert.ok(x.encuadre !== p[i - 1].encuadre || x.camara !== p[i - 1].camara); } });
    assert.deepEqual([p[0].encuadre, p[0].camara], ["medio", "paralaje"], "el primer plano es el que eligió el Director");
  }
  assert.deepEqual(PD.subPlanos(8, { semilla: 3 }), PD.subPlanos(8, { semilla: 3 }), "determinista");
  assert.ok(PD.subPlanos(8, { ritmo: "rapido" })!.length > PD.subPlanos(8, { ritmo: "calmo" })!.length, "rápido corta más seguido que calmo");
});

test("sub-planos: compilarGuion los pone en las escenas 2D largas, no en las cortas, ni con «planos»: false, ni en 3D, simulación, historia, lámina o comparador", () => {
  const g = validarGuion(base([
    { formato: "bloque", dur: 7, datos: { texto: "Larga" } },
    { formato: "bloque", dur: 2.6, datos: { texto: "Corta" } },
    { formato: "bloque", dur: 7, planos: false, datos: { texto: "Una toma" } },
    { formato: "gancho", dur: 6, camara: "foco", encuadre: "detalle", datos: { frase: "Con *cámara*" } },
  ]), cat);
  assert.ok(g.ok, g.errores.join(" "));
  const c = compilarGuion(g.guion!, { cat });
  assert.ok(c.escenas[0].planos && c.escenas[0].planos.length >= 3);
  assert.equal(c.escenas[1].planos, undefined); assert.equal(c.escenas[2].planos, undefined);
  assert.deepEqual([c.escenas[3].planos![0].encuadre, c.escenas[3].planos![0].camara], ["detalle", "foco"]);
  for (const f of PLANOS_SIN) assert.ok(["capa3d", "simulacion", "historia", "lamina", "comparador"].includes(f));
  assert.match(validarGuion(base([{ formato: "bloque", dur: 5, planos: "tal vez" as never, datos: { texto: "x" } }]), cat).errores.join(" "), /«planos» es true o "auto"/);
});

test("sub-planos: en cada corte cambia la cámara (otro plano, otro fondo) y el texto sigue dentro de la zona segura EXACTA", () => {
  const p = PD.subPlanos(9, { encuadre: "general", semilla: 2 })!, seguro = { x: 60, y: 200, w: 960, h: 1400 }, caja = { x0: 120, y0: 500, x1: 960, y1: 900 };
  const ctx = { zoomSeguro: 1, W: 1080, H: 1920, caja, seguro, foco: { x: 300, y: 520, w: 500, h: 160 } };
  for (let i = 1; i < p.length; i++) {
    const a = PD.camaraPlano(p, p[i].de - 0.02, p[i].de - 0.02, 2, ctx), b = PD.camaraPlano(p, p[i].de + 0.01, p[i].de + 0.01, 2, ctx);
    assert.equal(a.plano, i - 1); assert.equal(b.plano, i);
    const dif = Math.abs(a.fondo.z - b.fondo.z) + Math.abs(a.medio.z - b.medio.z) + Math.abs(a.medio.rot - b.medio.rot) + Math.abs(a.fondo.x - b.fondo.x);
    assert.ok(dif > 0.03, `corte ${i}: la cámara casi no cambia (${dif})`);
  }
  const k = 1, cx = 540, cy = 960, z0 = cx + (seguro.x - cx) * k, z1 = cx + (seguro.x + seguro.w - cx) * k, w0 = cy + (seguro.y - cy) * k, w1 = cy + (seguro.y + seguro.h - cy) * k;
  for (let t = 0; t < 9; t += 0.37) {
    const m = PD.camaraPlano(p, t, t, 2, ctx).medio, T = (x: number, y: number) => [cx + m.x * 1080 + m.z * (x - cx), cy + m.y * 1920 + m.z * (y - cy)];
    const [ax, ay] = T(caja.x0, caja.y0), [bx, by] = T(caja.x1, caja.y1), mr = Math.abs(m.rot) * 1920 * 0.5;
    assert.ok(m.z >= 1 && ax >= z0 - 2 - mr && bx <= z1 + 2 + mr && ay >= w0 - 2 - mr && by <= w1 + 2 + mr, `t=${t.toFixed(2)}: texto fuera (${[ax, ay, bx, by].map(Math.round)})`);
  }
});

// ---------------------------------------------------------------- 2. hoja: toma-sostenida
const pagina = (max: number): AnalisisPagina => ({ quieto: { pct: 10, pares: 20, intervalo: 0.2, cambioMedio: 0.05 }, tomas: { max, paso: 0.25, umbral: 0.03, lista: max > 3 ? [{ de: 30, a: 30 + max, dur: max }] : [] }, escenas: [{ j: 0, formato: "bloque", t: 1, texto: { cortado: [], fuera: [], bajoContraste: [] }, personajes: { superpuestos: [], cortados: [] } }] });
test("hoja: la regla «toma-sostenida» falla con una toma quieta de más de 3 s, pasa con 2,5 s y la corrige el Director de cámara", () => {
  const g = validarGuion(base([{ formato: "bloque", dur: 4, datos: { texto: "Hola" } }]), cat).guion!;
  const mal = armarMetricas(g, pagina(8.5), { cat }), bien = armarMetricas(g, pagina(2.5), { cat });
  const rm = mal.reglas.find(r => r.id === "toma-sostenida")!, rb = bien.reglas.find(r => r.id === "toma-sostenida")!;
  assert.equal(rm.ok, false); assert.match(rm.detalle, /8\.5 s \(de 30 a 38\.5 s\)/); assert.equal(mal.ok, false);
  assert.equal(rb.ok, true); assert.match(mal.resumen, /toma-sostenida/);
  assert.equal(rolDeFalla("toma-sostenida"), "camara");
  assert.equal(armarMetricas(g, { ...pagina(2), tomas: undefined }, { cat }).reglas.some(r => r.id === "toma-sostenida"), false, "sin medición (página vieja) no hay regla");
});

// ---------------------------------------------------------------- 3. subtítulo cinético
test("subtítulo cinético: es un estilo válido, la frase trae su palabra clave (la marcada con *asteriscos*) y tiempos por palabra", () => {
  const v = validarGuion(base([{ formato: "bloque", dur: "auto", datos: { texto: "x" }, voz: "Cada escena corta de plano como un *reel* de verdad." }], { subtitulos: { modo: "frase", estilo: "cinetico", palabras: 3 } }), cat);
  assert.ok(v.ok, v.errores.join(" "));
  const fr = compilarGuion(v.guion!, { cat, vozSeg: [3] }).escenas[0].frases!;
  const conReel = fr.find(f => /reel/i.test(f.texto))!;
  assert.equal(conReel.palabras[conReel.clave!].palabra.replace(/[^\p{L}]/gu, "").toLowerCase(), "reel");
  fr.forEach(f => f.palabras.forEach((w, i) => { if (i) assert.ok(w.at > f.palabras[i - 1].at); }));
});

// ---------------------------------------------------------------- 4. transiciones motivadas
test("transiciones: portal, barrido-desenfoque y glitch existen en el motor, en el guion y en el contrato del Director de cámara", () => {
  for (const t of TRANSICIONES_MOTIVADAS) { assert.ok((TRANSICIONES as readonly string[]).includes(t)); assert.equal(tipoTransicion(t), t); assert.match(promptSistemaCamara(), new RegExp(`«${t}»`)); }
  assert.equal(tipoTransicion("barrido"), "cortina", "el alias de siempre no cambia");
  const v = validarGuion(base([{ formato: "bloque", dur: 3, datos: { texto: "a" }, transicion: { tipo: "portal", dur: 0.6 } }, { formato: "bloque", dur: 3, datos: { texto: "b" } }]), cat);
  assert.ok(v.ok, v.errores.join(" ")); assert.equal(compilarGuion(v.guion!, { cat }).escenas[0].trans!.tipo, "portal");
});

const SON = [{ escena: 1, capa: "AMB", fuente: "room tone", material: "air", accion: "steady hum", espacio: "small room", distancia: "far", intensidad: "soft", nivel_voz_db: -22, loop: true }];
const mkc = (trs: string[]) => JSON.stringify({ sonido: SON, escenas: trs.map((t, i) => ({ beat: i + 1, encuadre: ["general", "detalle", "medio"][i % 3], camara: ["orbita", "paralaje", "acercar", "foco", "alejar"][i % 5], transicion: t, corteAlGolpe: false })) });
test("Director de cámara: portal a lo más 1, glitch a lo más 2, una motivada no se repite seguida; sin ninguna motivada solo avisa", () => {
  const ok = validarCamara(mkc(["portal", "fundido", "glitch", "barrido-desenfoque", "corte"]), { n: 5, sonido: false });
  assert.ok(ok.ok, ok.errores.join(" ")); assert.equal(ok.avisos.length, 0);
  assert.match(validarCamara(mkc(["portal", "fundido", "portal", "zoom", "corte"]), { n: 5, sonido: false }).errores.join(" "), /«portal» es un cambio de mundo/);
  assert.match(validarCamara(mkc(["glitch", "zoom", "glitch", "fundido", "glitch", "corte"]), { n: 6, sonido: false }).errores.join(" "), /«glitch» a lo más dos veces/);
  assert.match(validarCamara(mkc(["fundido", "barrido-desenfoque", "barrido-desenfoque", "zoom", "corte"]), { n: 5, sonido: false }).errores.join(" "), /repiten «barrido-desenfoque» seguidas/);
  const sin = validarCamara(mkc(["fundido", "fundido", "fundido", "fundido", "corte"]), { n: 5, sonido: false });
  assert.ok(sin.ok, "sin motivadas no se rechaza (el contrato viejo sigue valiendo)"); assert.match(sin.avisos.join(" "), /Ninguna transición motivada/); assert.match(sin.avisos.join(" "), /Todas las transiciones son «fundido»/);
  assert.ok(validarCamara(mkc(["fundido", "portal", "portal", "corte"].slice(0, 3).concat(["portal"])), { n: 4, sonido: false }).ok === false);
  assert.ok(validarCamara(mkc(["zoom", "fundido", "corte", "portal"]), { n: 4, sonido: false }).ok, "la transición de la última escena no cuenta (no hay a qué pasar)");
});

// ---------------------------------------------------------------- 5. mundos
test("mundos: el guion valida tipo y campos, recorta rótulos largos y los ignora en formatos de cuadro propio", () => {
  const er: string[] = [], av: string[] = [];
  assert.deepEqual(validarMundo("noir", "e", er, av), { tipo: "noir" });
  assert.deepEqual(validarMundo({ tipo: "pelea", a: "Claude", b: "un bug muy pero muy largo", remate: "derrotado" }, "e", er, av), { tipo: "pelea", a: "Claude", b: "un bug muy per", remate: "derrotado" });
  assert.match(av.join(" "), /mundo\.b tenía más de 14 caracteres/);
  validarMundo({ tipo: "arcade" }, "e", er, av); validarMundo({ tipo: "hud-juego", vidas: 9 }, "e", er, av); validarMundo({ tipo: "noir", color: "rojo" }, "e", er, av);
  assert.match(er.join(" "), /tipo uno de: hud-juego, pelea, noir, wireframe, ascii-glitch/); assert.match(er.join(" "), /vidas debe ser de 1 a 5/); assert.match(er.join(" "), /mundo\.color debe ser un color/);
  const v = validarGuion(base([{ formato: "bloque", dur: 3, mundo: { tipo: "wireframe" }, datos: { texto: "x" } }, { formato: "capa3d", dur: 3, mundo: { tipo: "noir" }, datos: { planos: [{ tipo: "texto", capa: "medio", texto: "hola", alto: 2 }] } }]), cat);
  assert.ok(v.ok, v.errores.join(" ")); assert.deepEqual(v.guion!.escenas[0].mundo, { tipo: "wireframe" }); assert.equal(v.guion!.escenas[1].mundo, undefined); assert.match(v.avisos.join(" "), /dibuja su propio cuadro/);
  assert.equal(compilarGuion(v.guion!, { cat }).escenas[0].mundo!.tipo, "wireframe");
  assert.ok((VIDEO_LIBS as readonly string[]).includes("pradera-mundos.js"));
});

const FUENTE = "Una prueba con 3 equipos.";
const gPlan = validarGuionista(JSON.stringify({ titulo: "Ritmo", beats: [
  { rol: "gancho", voz: "Tu video se queda quieto al final y la gente se va.", intencion: "Una frase grande que se detiene de golpe" },
  { rol: "desarrollo", voz: "Ahora la escena corta de plano cada dos o tres segundos.", intencion: "Una lista que avanza como un juego de niveles" },
  { rol: "desarrollo", voz: "El ritmo pelea contra la toma quieta y gana la pelea.", intencion: "Dos rivales frente a frente con barras de vida" },
  { rol: "cierre", voz: "Revisa tu próximo video y busca la toma sostenida.", intencion: "Una llamada a la acción simple y clara" },
], datosDuros: [], musica: { genero: "percusion-anuncio", energia: "alta", descripcion: "driving pulse" } }), { fuente: FUENTE, duracion: 16 }).valor!;
const escArte = (m: Array<unknown>) => JSON.stringify({ estilo: "neon", escenas: [
  { beat: 1, recurso: "tipografia", formato: "gancho", datos: { frase: "Se queda *quieto*" }, ...(m[0] ? { mundo: m[0] } : {}) },
  { beat: 2, recurso: "tipografia", formato: "lista", datos: { titulo: "Cada 2 o 3 s", items: ["General", "Detalle"] }, ...(m[1] ? { mundo: m[1] } : {}) },
  { beat: 3, recurso: "pieza", formato: "terminal", datos: { titulo: "~/hoja", lineas: [{ texto: "pradera hoja" }] }, ...(m[2] ? { mundo: m[2] } : {}) },
  { beat: 4, recurso: "tipografia", formato: "cta", datos: { texto: "Pruébalo", accion: "Revisa tu video" }, ...(m[3] ? { mundo: m[3] } : {}) },
] });
test("Director de arte: asigna un mundo por idea (la mitad a lo más, sin repetir seguido; pelea con A y B) y el ensamblado lo lleva a la escena", () => {
  const o = { cat, guionista: gPlan, maxImagenes: 0, imagenesLocales: false };
  const ok = validarArte(escArte([null, { tipo: "hud-juego", puntaje: 900 }, null, { tipo: "noir" }]), o);
  assert.ok(ok.ok, ok.errores.join(" "));
  assert.match(validarArte(escArte([{ tipo: "noir" }, { tipo: "wireframe" }, { tipo: "noir" }, null]), o).errores.join(" "), /a lo más 2/);
  assert.match(validarArte(escArte([null, { tipo: "noir" }, { tipo: "noir" }, null]), o).errores.join(" "), /repiten el mundo «noir»/);
  assert.match(validarArte(escArte([null, null, { tipo: "pelea", a: "Ritmo" }, null]), o).errores.join(" "), /«pelea» necesita «a» y «b»/);
  for (const m of MUNDOS) assert.match(promptSistemaArte(cat, 0, { imagenesLocales: false }), new RegExp(`«${m}»`));
  const cam = validarCamara(mkc(["portal", "glitch", "barrido-desenfoque", "corte"]), { n: 4, sonido: false }).valor!;
  const plan = ensamblarPlan(gPlan, ok.valor!, { ...cam, sonido: [] }, { aspecto: "9:16" }, cat), esc = (plan.guion as { escenas: Array<Record<string, unknown>> }).escenas;
  assert.deepEqual(esc[1].mundo, { tipo: "hud-juego", puntaje: 900 }); assert.equal(esc[0].mundo, undefined);
  assert.deepEqual(esc[0].transicion, { tipo: "portal", dur: 0.6 }, "la motivada trae su duración (el portal necesita tiempo para leerse)");
  assert.ok(validarGuion(plan.guion, cat).ok, validarGuion(plan.guion, cat).errores.join(" "));
});

// ---------------------------------------------------------------- 6. mascota
test("mascota: valida la apariencia con el MISMO validador de los personajes vector y no convive con una historia", () => {
  const v = validarGuion(base([{ formato: "bloque", dur: 3, datos: { texto: "x" } }], { mascota: { cuerpo: "redondo", color: "#ff8a3d", accesorio: "antenas", tamano: 0.12 } }), cat);
  assert.ok(v.ok, v.errores.join(" ")); assert.deepEqual(v.guion!.mascota, { cuerpo: "redondo", color: "#ff8a3d", accesorio: "antenas", tamano: 0.12 });
  assert.equal(compilarGuion(v.guion!, { cat }).mascota!.cuerpo, "redondo");
  const mal = validarGuion(base([{ formato: "bloque", dur: 3, datos: { texto: "x" } }], { mascota: { cuerpo: "cubo" as never, tamano: 0.5 } }), cat);
  assert.match(mal.errores.join(" "), /mascota\.cuerpo debe ser uno de: redondo, anguloso, pixel/); assert.match(mal.errores.join(" "), /mascota\.tamano debe estar entre 0,08 y 0,2/);
});

// ---------------------------------------------------------------- 7. dibujado (Chrome o Edge)
test("dibujo: una escena quieta de 7 s sin sub-planos es «toma sostenida»; con sub-planos ninguna toma pasa de 3 s", { skip: !navegador && "sin Chrome ni Edge" }, async () => {
  const quieta = validarGuion(base([{ formato: "bloque", dur: 7, planos: false, datos: { texto: "Una sola *toma*" } }], { estilo: "suizo" }), cat).guion!;
  const cortes = validarGuion(base([{ formato: "bloque", dur: 7, datos: { texto: "Una sola *toma*" } }], { estilo: "suizo" }), cat).guion!;
  const r = await probeGuiones([{ guion: quieta, times: [], analisis: { muestras: 8 } }, { guion: cortes, times: [], analisis: { muestras: 8 } }]);
  const [a, b] = r.results.map(x => x.analisis!.tomas!);
  assert.ok(a.max > TOMA_MAX_SEG, `sin sub-planos: ${a.max} s`); assert.ok(b.max <= TOMA_MAX_SEG, `con sub-planos: ${b.max} s`);
  assert.deepEqual(r.results[1].analisis!.escenas[0].texto.cortado, []); assert.deepEqual(r.results[1].analisis!.escenas[0].texto.fuera, []);
});

test("dibujo: el subtítulo cinético muestra las palabras al ritmo de la voz, la clave grande y todo dentro de la zona segura", { skip: !navegador && "sin Chrome ni Edge" }, async () => {
  const g = validarGuion(base([{ formato: "bloque", dur: "auto", planos: false, datos: { texto: "Mira" }, voz: "Esto corta como *reel*." }], { subtitulos: { modo: "frase", estilo: "cinetico", palabras: 4 } }), cat).guion!;
  const c = compilarGuion(g, { cat, vozSeg: [2] }), f = c.escenas[0].frases![0], k = f.clave!, tk = c.escenas[0].ini + f.at + f.palabras[k].at;
  const r = (await probeGuiones([{ guion: g, vozSeg: [2], times: [Math.max(0.05, c.escenas[0].ini + f.at + f.palabras[0].at + 0.05), tk + 0.45] }])).results[0];
  assert.ok(r.ok, r.error); const L = r.layout!, sg = L.seguro;
  const [antes, despues] = r.frames.map(fr => fr.rects.filter(x => (x as { c?: number }).c && x.a > 0.5));
  assert.ok(antes.length >= 1 && !antes.some(x => /REEL/.test(String(x.t))), "antes de su instante la clave no está");
  const clave = despues.find(x => /REEL/.test(String(x.t)))!, chicas = despues.filter(x => !/REEL/.test(String(x.t)));
  assert.ok(clave, JSON.stringify(despues.map(x => x.t))); assert.ok(chicas.length >= 2);
  assert.ok(clave.h >= 1.5 * Math.max(...chicas.map(x => x.h)), `clave ${clave.h} vs ${Math.max(...chicas.map(x => x.h))}`);
  for (const x of despues) assert.ok(x.x >= sg.x - 2 && x.x + x.w <= sg.x + sg.w + 2 && x.y >= sg.y - 2 && x.y + x.h <= sg.y + sg.h + 2, `${x.t} fuera de la zona segura: ${JSON.stringify([x, sg])}`);
});

test("dibujo: los cinco mundos, las transiciones motivadas y la mascota se dibujan sin errores, sin texto cortado y de forma determinista", { skip: !navegador && "sin Chrome ni Edge" }, async () => {
  const g = validarGuion(base([
    { formato: "bloque", dur: 3, mundo: { tipo: "hud-juego", puntaje: 600 }, datos: { texto: "Sube de *nivel*" }, transicion: { tipo: "portal", dur: 0.5 } },
    { formato: "bloque", dur: 3.5, mundo: { tipo: "pelea", a: "Ritmo", b: "Toma quieta" }, datos: { texto: "A contra *B*" }, transicion: { tipo: "barrido-desenfoque", dur: 0.35 } },
    { formato: "bloque", dur: 3, mundo: { tipo: "noir" }, datos: { texto: "La *pista*" }, transicion: { tipo: "glitch", dur: 0.3 } },
    { formato: "bloque", dur: 3, mundo: { tipo: "wireframe" }, datos: { texto: "Cómo está *armado*" }, transicion: { tipo: "fundido", dur: 0.3 } },
    { formato: "bloque", dur: 3, mundo: { tipo: "ascii-glitch" }, datos: { texto: "Render *listo*" } },
  ], { mascota: { cuerpo: "anguloso", color: "#2e86ab" } }), cat);
  assert.ok(v_ok(g), g.errores.join(" "));
  const c = compilarGuion(g.guion!, { cat }), ts = [0.3, c.escenas[1].ini - 0.25, c.escenas[1].ini + 2.9, c.escenas[2].ini - 0.17, c.escenas[2].ini + 1, c.escenas[3].ini - 0.15, c.escenas[3].ini + 1, c.escenas[4].ini + 1.2];
  const r = await probeGuiones([{ guion: g.guion!, times: ts, analisis: { muestras: 8 } }, { guion: g.guion!, times: ts }, { guion: { ...g.guion!, mascota: undefined }, times: [0.3] }]);
  const [a, b, sin] = r.results;
  assert.ok(a.ok && b.ok, a.error ?? b.error);
  assert.deepEqual(a.frames.map(f => f.hash), b.frames.map(f => f.hash), "mismo guion, mismos cuadros");
  assert.notEqual(sin.frames[0].hash, a.frames[0].hash, "la mascota se ve");
  for (const e of a.analisis!.escenas) { assert.deepEqual(e.texto.cortado, [], `escena ${e.j}`); assert.deepEqual(e.texto.fuera, [], `escena ${e.j}`); }
  assert.ok(a.frames[2].rects.some(x => /TOMA QUIETA/.test(String(x.t))) && a.frames[2].rects.some(x => /DERROTADO/.test(String(x.t))), "la pelea muestra los rivales y el remate");
  assert.ok(a.frames[7].rects.some(x => /^FRAME \d{4}$/.test(String(x.t))), "ascii-glitch rotula el cuadro");
});
function v_ok(v: { ok: boolean }): boolean { return v.ok; }
