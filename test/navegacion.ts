/**
 * Pruebas de la navegación de los bots (las llama test/harness.ts): lógica pura de webview/navegacion.ts (clasificación de obstáculos, ruta, salto,
 * atasco, desatasco, separación, determinismo) y, en un navegador sin cabeza, el mundo real con los tres bots sobre la mesa, los cuatro temas,
 * el trabajo frente al escritorio, las gracias de cada bot y «reducir movimiento». Sin navegador la parte del mundo se OMITE con un mensaje.
 */
import * as http from "node:http";
import * as fs from "node:fs";
import * as path from "node:path";
import { findBrowser, launchBrowser, closeBrowser, rmProfile } from "../src/runner/video";
import {
  partesDe, obstaculosDe, MapaNav, Marcha, PERFILES, perfilDe, ruta, largoRuta, sdf, caja, circulo, puestosAlrededor, acercamiento, rngSemilla, cajasSolapan,
  type Prim, type Obstaculo, type Huella, type Caja, type Nodo, type Vecino, type Fisico, type Tipo, type EventoMarcha,
} from "../webview/navegacion";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const DT = 1 / 30;

// ---------------------------------------------------------------- piezas de apoyo
/** Cubo (12 triángulos) como primitiva de malla, opcionalmente girado `giro` rad alrededor de su centro (o de `pivote`). */
function cubo(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: string, giro = 0, pivote?: [number, number]): Prim {
  const cx = pivote?.[0] ?? (x0 + x1) / 2, cz = pivote?.[1] ?? (z0 + z1) / 2, c = Math.cos(giro), s = Math.sin(giro), pos: number[] = [];
  for (const y of [y0, y1]) for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) { const dx = x - cx, dz = z - cz; pos.push(cx + dx * c - dz * s, y, cz + dx * s + dz * c); }
  const index = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  return { mat, pos: new Float32Array(pos), index: new Uint16Array(index) };
}
const obsDe = (prims: Prim[]) => obstaculosDe(partesDe(prims), { sueloY: () => 0 });
/** Obstáculo sólido a mano para armar mapas de prueba. */
function sol(id: string, huella: Huella, fisico: Exclude<Fisico, "ninguno">, alto: number, tipo: Tipo = fisico): Obstaculo { return { id, nombre: id, tipo, fisico, huella, alto, usos: [], mats: [] }; }
const mapaDe = (obs: Obstaculo[]) => new MapaNav(obs, { radio: 8.5 });
const otrosDe = (bs: Marcha[], yo: Marcha): Vecino[] => bs.filter(o => o !== yo).map(o => ({ id: o.id, x: o.x, z: o.z, vx: o.vx, vz: o.vz, r: o.perfil.radio }));
/** Muestrea la ruta cada 5 cm: [x, z, ¿tramo de salto?]. */
function muestras(r: Nodo[], paso = 0.05) {
  const out: Array<[number, number, boolean]> = [];
  for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i].x - r[i - 1].x, r[i].z - r[i - 1].z), n = Math.max(1, Math.ceil(d / paso)); for (let k = 0; k <= n; k++) { const t = k / n; out.push([r[i - 1].x + (r[i].x - r[i - 1].x) * t, r[i - 1].z + (r[i].z - r[i - 1].z) * t, !!r[i].salta]); } }
  return out;
}
/** Menor distancia con signo a las huellas sólidas a lo largo de una ruta (sin contar los tramos de salto). */
const minHolgura = (obs: Obstaculo[], r: Nodo[]) => Math.min(...muestras(r).filter(m => !m[2]).map(([x, z]) => Math.min(...obs.map(o => sdf(o.huella, x, z)))));

/** Lector mínimo de GLB (solo posiciones, índices, materiales y anclas): la escena real, sin three.js. */
function leerGlb(file: string) {
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString()), bin = b.subarray(20 + jl + 8);
  const acc = (i: number) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = ({ 5126: 4, 5123: 2, 5125: 4, 5121: 1 } as Record<number, number>)[a.componentType], nc = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type];
    const stride = v.byteStride || n * nc, off = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * nc);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) { const p = off + k * stride + c * n; out[k * nc + c] = a.componentType === 5126 ? bin.readFloatLE(p) : a.componentType === 5123 ? bin.readUInt16LE(p) : a.componentType === 5125 ? bin.readUInt32LE(p) : bin.readUInt8(p); }
    return out;
  };
  const prims: Prim[] = [], anchors: Record<string, [number, number, number]> = {};
  for (const nd of j.nodes) {
    if (/^(anchor|block)_/.test(nd.name)) anchors[nd.name] = nd.translation ?? [0, 0, 0];
    if (nd.mesh === undefined || /^terrain/i.test(nd.name)) continue;
    for (const p of j.meshes[nd.mesh].primitives) prims.push({ mat: j.materials[p.material]?.name ?? "", pos: acc(p.attributes.POSITION), index: p.indices !== undefined ? acc(p.indices) : undefined });
  }
  return { prims, anchors };
}

/** Simulación pura: n bots, cada uno con su meta; devuelve eventos y recorridos. */
function simular(m: MapaNav, bots: Marcha[], seg: number, cada?: (t: number) => void) {
  const ev: Array<{ id: string; e: EventoMarcha; t: number; d?: { x?: number; z?: number; lejos?: boolean; n?: number } }> = []; let t = 0;
  for (const b of bots) { const prev = b.onEvento; b.onEvento = (e, d) => { ev.push({ id: b.id, e, t, d }); prev(e, d); }; }
  for (let k = 0; k < seg * 30; k++) { t += DT; for (const b of bots) b.update(DT, otrosDe(bots, b)); cada?.(t); }
  return ev;
}

export async function navegacionTests(ok: Ok, eq: Eq, tmp: string, root: string) {
  void tmp;
  console.log("navegación: clasificación de obstáculos desde las mallas");
  // mesa baja con patas, piedra baja y alta, árbol con copa alta, flores, camino, pasto, arbolito, arbusto y un cerco girado
  const mesa = obsDe([cubo(-1, 1, 0.6, 0.68, -0.4, 0.4, "table_top"), cubo(-0.9, -0.6, 0, 0.6, -0.3, 0.3, "bark"), cubo(0.6, 0.9, 0, 0.6, -0.3, 0.3, "bark"), cubo(-0.5, 0, 0.68, 1.0, -0.2, 0.2, "laptop")]);
  eq("una mesa con patas y laptops es UN objeto: escritorio saltable e interactivo (se trabaja en él), su altura no cuenta la laptop", mesa.filter(o => o.fisico !== "ninguno").map(o => [o.nombre, o.tipo, o.fisico, o.usos, +o.alto.toFixed(2)]), [["escritorio", "interactivo", "saltable", ["trabajar"], 0.68]]);
  const rocaBaja = obsDe([cubo(-0.4, 0.4, 0, 0.5, -0.4, 0.4, "rock_a")]), rocaAlta = obsDe([cubo(-0.4, 0.4, 0, 1.4, -0.4, 0.4, "rock_c")]);
  eq("una piedra de 50 cm es saltable y una de 1,4 m se rodea", [rocaBaja[0].nombre, rocaBaja[0].tipo, rocaAlta[0].tipo], ["piedra", "saltable", "rodeable"]);
  const piedrita = obsDe([cubo(-0.15, 0.15, 0, 0.12, -0.15, 0.15, "rock_b")]);
  ok("una piedrita de 12 cm se pisa (pisable, no bloquea)", piedrita[0].tipo === "pisable" && piedrita[0].fisico === "ninguno");
  const arbol = obsDe([cubo(-0.2, 0.2, 0, 2.2, -0.2, 0.2, "bark"), cubo(-1.5, 1.5, 1.8, 3.4, -1.5, 1.5, "leaf_b")]).filter(o => o.fisico !== "ninguno");
  ok("un árbol: solo el tronco estorba (la copa alta no: se camina por debajo); es rodeable", arbol.length === 1 && arbol[0].nombre === "árbol" && arbol[0].tipo === "rodeable" && radioDe0(arbol[0]) < 0.45, JSON.stringify(arbol.map(o => o.huella)));
  const verde = obsDe([cubo(-0.5, 0.5, 0, 0.08, -0.5, 0.5, "grass_light"), cubo(1, 1.2, 0, 0.3, 1, 1.2, "petal_pink"), cubo(2, 2.6, 0, 0.05, 2, 2.6, "path_a")]);
  ok("pasto, flores y camino son pisables y no entran en los sólidos", verde.length === 3 && verde.every(o => o.tipo === "pisable") && mapaDe(verde).solidos.length === 0);
  const brote = obsDe([cubo(-0.04, 0.04, 0, 0.7, -0.04, 0.04, "bark_dark"), cubo(-0.3, 0.3, 0.3, 0.85, -0.3, 0.3, "leaf_b")]).filter(o => o.fisico !== "ninguno");
  eq("un arbolito (tronco + hojas bajas) es interactivo: se riega y se olfatea; estorba como rodeable", brote.map(o => [o.nombre, o.tipo, o.fisico, o.usos]), [["arbolito", "interactivo", "rodeable", ["olfatear", "regar"]]]);
  const mata = obsDe([cubo(-0.5, 0.5, 0, 0.5, -0.5, 0.5, "leaf_a")]).filter(o => o.fisico !== "ninguno");
  eq("un arbusto bajo es interactivo (se riega) y se rodea (no se pisa)", mata.map(o => [o.nombre, o.tipo, o.fisico]), [["arbusto", "interactivo", "rodeable"]]);
  const cerco = obsDe([cubo(-1.1, 1.1, 0.4, 0.46, -0.03, 0.03, "cabin_wood", 0.61), cubo(-1.0, -0.9, -0.1, 0.6, -0.05, 0.05, "cabin_wood_dark", 0.61, [0, 0])]).filter(o => o.fisico !== "ninguno");
  ok("la huella sale de la caja envolvente real y orientada: un cerco girado 35° es una caja larga y delgada con ese giro", cerco.length === 1 && cerco[0].huella.k === "b" && cerco[0].huella.hx > 1 && cerco[0].huella.hz < 0.15 && Math.abs(Math.abs(Math.atan2(cerco[0].huella.s, cerco[0].huella.c)) % Math.PI - 0.61) < 0.05, JSON.stringify(cerco[0]?.huella));
  const dosPiedras = obsDe([cubo(0, 0.8, 0, 0.5, 0, 0.8, "rock_a"), cubo(0.7, 1.5, 0, 0.5, 0.7, 1.5, "rock_b")]).filter(o => o.fisico !== "ninguno");
  eq("dos piedras que se tocan siguen siendo dos piedras", dosPiedras.length, 2);
  ok("dos cajas orientadas cercanas se detectan solapadas por separación de ejes, y las lejanas no", cajasSolapan(caja(0, 0, 1, 0.2, 0.5), caja(0.5, 0.3, 1, 0.2, -0.5)) && !cajasSolapan(caja(0, 0, 1, 0.2, 0), caja(0, 1, 1, 0.2, 0)));

  console.log("navegación: la escena real (scene.glb)");
  const { prims, anchors } = leerGlb(path.join(root, "media", "models", "scene.glb"));
  const real = obsDe(prims), sols = real.filter(o => o.fisico !== "ninguno"), mReal = new MapaNav(real, { radio: 8.5 });
  const tipos: Record<string, number> = {}; for (const o of real) tipos[o.tipo] = (tipos[o.tipo] ?? 0) + 1;
  ok("de la escena real salen sólidos de los cuatro tipos y cientos de pisables (flores, pasto, camino)", sols.length >= 20 && (tipos.saltable ?? 0) > 0 && (tipos.rodeable ?? 0) > 0 && (tipos.interactivo ?? 0) > 0 && (tipos.pisable ?? 0) > 100, JSON.stringify(tipos));
  const desk = sols.find(o => o.usos.includes("trabajar"))!;
  ok("el escritorio sale de las mallas: caja orientada centrada en anchor_desk (a menos de 15 cm) y larga como la mesa (≈2,5 × 0,8 m)", !!desk && desk.huella.k === "b" && Math.hypot(desk.huella.x - anchors.anchor_desk[0], desk.huella.z - anchors.anchor_desk[2]) < 0.15 && desk.huella.hx > 1.1 && desk.huella.hx < 1.4 && desk.huella.hz > 0.3 && desk.huella.hz < 0.5, JSON.stringify(desk?.huella));
  eq("el escritorio es interactivo y saltable (0,68 m)", [desk.tipo, desk.fisico, +desk.alto.toFixed(2)], ["interactivo", "saltable", 0.68]);
  const brotes = [1, 2, 3, 4].map(i => sols.find(o => o.nombre === "arbolito" && Math.hypot(o.huella.x - anchors[`anchor_tree_${i}`][0], o.huella.z - anchors[`anchor_tree_${i}`][2]) < 0.15));
  ok("los 4 arbolitos de la escena (anchor_tree_N) salen interactivos con su huella en el árbol", brotes.every(o => !!o && o.tipo === "interactivo" && o.usos.includes("regar")));
  const cab = sols.find(o => o.nombre === "cabaña")!;
  ok("la cabaña es rodeable y su huella cubre el centro de la casa, pero no el porche (los bots duermen ahí)", cab.tipo === "rodeable" && sdf(cab.huella, -6, -6) < -1 && ["anchor_porch_1", "anchor_porch_2", "anchor_porch_3"].every(k => sdf(cab.huella, anchors[k][0], anchors[k][2]) > 0));
  ok("ninguna ancla de trabajo, de riego ni de puerta cae dentro de una huella sólida", Object.entries(anchors).filter(([k]) => /anchor_(work|water|door)/.test(k)).every(([, v]) => !sols.some(o => sdf(o.huella, v[0], v[2]) < 0)));
  ok("los cercos y piedras bajas son saltables y las piedras grandes se rodean", sols.some(o => o.nombre === "cerco" && o.fisico === "saltable") && sols.some(o => o.nombre === "piedra" && o.fisico === "saltable") && sols.some(o => o.nombre === "piedra" && o.fisico === "rodeable"));
  const dogG = mReal.grilla(PERFILES.samoyedo, true);
  const pistaTrabajo = { x: anchors.anchor_work_2[0], z: anchors.anchor_work_2[2] }, puestos = puestosAlrededor(desk, 12, pistaTrabajo, 0.5);
  ok("los 12 puestos frente al escritorio (6 por lado, 2 filas) quedan todos fuera de su huella, a la distancia pedida o más", puestos.length === 12 && puestos.every(p => sdf(desk.huella, p.x, p.z) >= 0.49), JSON.stringify(puestos.map(p => +sdf(desk.huella, p.x, p.z).toFixed(2))));
  ok("miran al eje de la mesa (el punto de mira está sobre ella) y los 3 primeros quedan del lado de las anclas del modelo", puestos.every(p => sdf(desk.huella, p.mx, p.mz) < 0) && puestos.slice(0, 3).every(p => Math.hypot(p.x - pistaTrabajo.x, p.z - pistaTrabajo.z) < 1.3), JSON.stringify(puestos.slice(0, 3)));
  ok("para el perro (cuerpo ancho y hocico largo) hay puestos libres de verdad frente al escritorio", puestosAlrededor(desk, 12, pistaTrabajo, PERFILES.samoyedo.alcance + 0.1).filter(p => mReal.destinoValido(dogG, p.x, p.z, 0)).length >= 3);
  const ap = acercamiento(desk, { x: -3, z: 2 }, 0.5);
  ok("el punto de acercamiento queda a la distancia pedida del borde, del lado del que se viene", Math.abs(sdf(desk.huella, ap.x, ap.z) - 0.5) < 0.01 && Math.hypot(ap.x + 3, ap.z - 2) < Math.hypot(desk.huella.x + 3, desk.huella.z - 2));

  console.log("navegación: ruta, curva, salto y destinos");
  const perro = PERFILES.samoyedo, robot = PERFILES.robot;
  const unArbol = [sol("arbol", circulo(0, 0, 0.5), "rodeable", 3)], mA = mapaDe(unArbol), gA = mA.grilla(perro, true);
  const rA = ruta(mA, gA, -5, 0, 5, 0)!;
  ok("la ruta rodea un árbol sin tocar su huella (con el cuerpo del bot afuera) y se curva en vez de empujar", !!rA && minHolgura(unArbol, rA) >= perro.radio - 0.2 && Math.max(...rA.map(n => Math.abs(n.z))) > 0.6 && largoRuta(rA) < 13, JSON.stringify(rA));
  const muro = [sol("muro", caja(0, 0, 0.4, 3.2), "saltable", 0.6)], mM = mapaDe(muro);
  const rPerro = ruta(mM, mM.grilla(perro, true), -3, 0, 3, 0)!, rRobot = ruta(mM, mM.grilla(robot, true), -3, 0, 3, 0)!;
  eq("rodear un muro largo cuesta mucho más: el perro lo SALTA (un solo salto, directo)", [rPerro.filter(n => n.salta).length, largoRuta(rPerro) < 7.5], [1, true]);
  ok("el robot (salta 35 cm) no salta lo que el perro sí: rodea el muro, con una ruta bastante más larga", rRobot.every(n => !n.salta) && largoRuta(rRobot) > largoRuta(rPerro) + 2 && minHolgura(muro, rRobot) >= robot.radio - 0.2, `${largoRuta(rRobot)} vs ${largoRuta(rPerro)}`);
  const tapado = [...muro, sol("macizo", caja(1.5, 0, 0.9, 3.2), "rodeable", 2)], mT = mapaDe(tapado), rT = ruta(mT, mT.grilla(perro, true), -3, 0, 4, 0);
  ok("si del otro lado no hay espacio libre (un macizo pegado al muro) no salta: rodea por los extremos", !!rT && rT.every(n => !n.salta), JSON.stringify(rT));
  const corta = [sol("mesita", caja(0, 0, 0.5, 0.8), "saltable", 0.68)], mC = mapaDe(corta), rC = ruta(mC, mC.grilla(perro, true), -2, 0, 2, 0)!;
  ok("una mesita que se rodea fácil no se salta (solo se salta cuando rodear cuesta bastante más)", !!rC && rC.every(n => !n.salta) && largoRuta(rC) < 6.5, `${largoRuta(rC)}`);
  const rSin = ruta(mM, mM.grilla(perro, false), -3, 0, 3, 0)!;
  ok("con «reducir movimiento» (sin saltos) el perro también rodea", rSin.every(n => !n.salta) && largoRuta(rSin) > 9);

  const mO = mapaDe([sol("caja", caja(2, 0, 1, 0.5), "rodeable", 1)]), bot = new Marcha(mO, perro, -4, 0, 1.9, 5, "a");
  ok("un destino DENTRO de un obstáculo se corrige al punto libre más cercano (con el cuerpo afuera), nunca se camina hacia adentro", bot.irA(2, 0, false) && sdf(mO.solidos[0].huella, bot.destino!.x, bot.destino!.z) >= perro.radio - 1e-6 && !mO.dentro(bot.destino!.x, bot.destino!.z), JSON.stringify(bot.destino));
  const mGrande = mapaDe([sol("laguna", circulo(0, 0, 3), "rodeable", 2)]), hondo = new Marcha(mGrande, perro, -6, 0, 1.9, 5, "h");
  ok("si está muy adentro (a más de 1,2 m de un lugar libre) el destino de paseo se rechaza, y en un puesto de tarea se corrige igual", hondo.irA(0, 0, false) === false && hondo.estado === "quieto" && hondo.irA(0, 0, true) && sdf(mGrande.solidos[0].huella, hondo.destino!.x, hondo.destino!.z) >= perro.radio - 1e-6);
  const gO = mO.grilla(perro, true), rng = rngSemilla(11); let malos = 0, n = 0;
  for (let i = 0; i < 500; i++) { const d = mO.destinoAlAzar(gO, rng, { x: -4, z: 0 }); if (!d) continue; n++; if (mO.dentro(d.x, d.z) || sdf(mO.solidos[0].huella, d.x, d.z) < perro.radio || Math.hypot(d.x, d.z) >= 8.5) malos++; }
  ok("los destinos de paseo se eligen solo en zonas libres y alcanzables (500 sorteos, ninguno dentro de un obstáculo ni fuera del prado)", n > 400 && malos === 0, `${n} destinos, ${malos} malos`);
  const anillo = Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return sol("a" + k, caja(Math.cos(a) * 2.3, Math.sin(a) * 2.3, 1.2, 0.3, a + Math.PI / 2), "rodeable", 2); });
  const mE = mapaDe(anillo), gE = mE.grilla(perro, true);
  ok("el prueba del anillo cerrado está bien armada: el centro es una celda libre pero aislada del resto", mE.libre(gE, 0, 0) && gE.reg[mE.idx(0, 0)] !== gE.main);
  let t0 = Date.now(); const rE = ruta(mE, gE, -6, 0, 0, 0);
  ok("un destino encerrado (alcanzable por ningún lado) no cuelga el planificador: responde «no hay camino» rápido", rE === null && Date.now() - t0 < 1000, `${Date.now() - t0} ms`);
  const bE = new Marcha(mE, perro, -6, 0, 1.9, 1, "e");
  eq("…y el caminante lo rechaza (paseo) sin moverse", [bE.irA(0, 0, false), bE.estado], [false, "quieto"]);
  t0 = Date.now(); const rTope = ruta(mA, gA, -7, 0, 7, 0, { tope: 8 });
  ok("el tope de nodos corta la búsqueda: con 8 nodos de tope una ruta larga no se devuelve", rTope === null && ruta(mA, gA, -7, 0, 7, 0, { tope: 8000 }) !== null && Date.now() - t0 < 500);

  console.log("navegación: el caminante (giro, salto, atasco, desatasco, separación)");
  // cruza el muro saltando
  const salta = new Marcha(mM, perro, -3, 0, 1.9, 3, "s"); salta.irA(3, 0);
  let maxAlto = 0, dentroMuro = false; const evS = simular(mM, [salta], 8, () => { maxAlto = Math.max(maxAlto, salta.alto); if (salta.estado !== "salto" && salta.estado !== "aterriza" && salta.estado !== "prep" && muro.some(o => sdf(o.huella, salta.x, salta.z) < 0)) dentroMuro = true; });
  ok("el perro salta el muro: impulso (prep), arco por el aire, aterriza al otro lado y llega a su destino", evS.some(e => e.e === "salto") && evS.some(e => e.e === "aterrizaje") && evS.some(e => e.e === "llegada") && maxAlto > 0.45 && Math.hypot(salta.x - 3, salta.z) < 0.2 && !dentroMuro, JSON.stringify({ maxAlto, x: salta.x, z: salta.z, dentroMuro }));
  const rob = new Marcha(mM, robot, -3, 0, 1.25, 3, "r"); rob.irA(3, 0); const evR = simular(mM, [rob], 16);
  ok("el robot llega al otro lado rodeando: ningún salto", evR.some(e => e.e === "llegada") && !evR.some(e => e.e === "salto") && Math.hypot(rob.x - 3, rob.z) < 0.2);
  const alto = new Marcha(mM, perro, -3, 0, 1.9, 4, "p"); alto.saltarA(-2, 0, 0.5, "posado"); simular(mM, [alto], 2);
  eq("subirse a algo: salta y queda posada a esa altura", [alto.estado, +alto.alto.toFixed(2)], ["posado", 0.5]);
  const sinSalto = new Marcha(mM, perro, -3, 0, 1.9, 3, "q"); sinSalto.setSalta(false); sinSalto.irA(3, 0); const evQ = simular(mM, [sinSalto], 16);
  ok("con saltos apagados llega rodeando, sin saltar", evQ.some(e => e.e === "llegada") && !evQ.some(e => e.e === "salto"));

  // atasco: rodeado por vecinos quietos que no lo dejan avanzar
  const libre = mapaDe([]), pegado = new Marcha(libre, perro, 0, 0, 1.9, 9, "pegado"); pegado.irA(5, 0);
  const jaula: Vecino[] = Array.from({ length: 8 }, (_, k) => ({ id: "j" + k, x: Math.cos((k * Math.PI) / 4) * 0.6, z: Math.sin((k * Math.PI) / 4) * 0.6, vx: 0, vz: 0, r: perro.radio }));
  const evA: Array<{ e: EventoMarcha; t: number; d?: { x?: number; z?: number; lejos?: boolean; n?: number } }> = []; let t = 0, recorrido = 0, px = 0, pz = 0; const destinos: Array<{ x: number; z: number }> = [{ x: 5, z: 0 }];
  pegado.onEvento = (e, d) => { evA.push({ e, t, d }); if (e === "desvio" && d?.x != null) destinos.push({ x: d.x, z: d.z! }); };
  for (let k = 0; k < 12 * 30; k++) { t += DT; pegado.update(DT, jaula); recorrido += Math.hypot(pegado.x - px, pegado.z - pz); px = pegado.x; pz = pegado.z; }
  const atascos = evA.filter(e => e.e === "atasco"), desvios = evA.filter(e => e.e === "desvio");
  ok("sin avanzar ~1,5 s deja de empujar: avisa el atasco (1.º a los ~1,5 s, luego cada ~2,4 s con el gesto)", atascos.length >= 3 && atascos[0].t > 1.4 && atascos[0].t < 1.9 && atascos[1].t - atascos[0].t > 2 && atascos[1].t - atascos[0].t < 3, JSON.stringify(atascos.map(a => +a.t.toFixed(2))));
  ok("tras cada atasco replanifica hacia OTRO destino (lejos del anterior)", desvios.length >= 3 && destinos.slice(1, 3).every((d, i) => Math.hypot(d.x - destinos[i].x, d.z - destinos[i].z) > 1.5), JSON.stringify(destinos));
  ok("al 3.er atasco seguido elige un punto libre lejano (≥ 4 m) y avisa «lejos»", desvios[2]?.d?.lejos === true && Math.hypot(desvios[2].d!.x! - 0, desvios[2].d!.z! - 0) >= 4 && !desvios[0].d?.lejos && !desvios[1].d?.lejos, JSON.stringify(desvios.map(d => d.d)));
  ok("nunca queda temblando: en 12 s apretado entre vecinos recorre menos de 1,5 m", recorrido < 1.5, `${recorrido.toFixed(2)} m`);

  // desatasco: nace dentro de la mesa
  const mD = mReal, dentro = new Marcha(mD, perro, desk.huella.x, desk.huella.z, 1.9, 2, "nace"); const evD = simular(mD, [dentro], 3);
  ok("un bot que nace dentro del escritorio sale al punto libre más cercano en menos de 2 s, sin cruzar nada más", evD.some(e => e.e === "rescate") && evD.some(e => e.e === "rescatado") && !mD.dentro(dentro.x, dentro.z) && sdf(desk.huella, dentro.x, dentro.z) >= perro.radio - 1e-6 && evD.find(e => e.e === "rescatado")!.t < 2, JSON.stringify(evD.map(e => [e.e, +e.t.toFixed(2)])));
  const agua = new MapaNav(obsDe([]), { radio: 8.5, seco: (x, z) => Math.hypot(x - 4, z) > 2 }), nadando = new Marcha(agua, perro, 4, 0, 1.9, 2, "agua"); simular(agua, [nadando], 3);
  ok("lo mismo si queda en el agua: sale a tierra firme", !agua.dentro(nadando.x, nadando.z));

  // de frente
  const mF = mapaDe([]), A = new Marcha(mF, perro, -3, 0, 1.9, 1, "a"), B = new Marcha(mF, perro, 3, 0, 1.9, 2, "b"); A.irA(3, 0); B.irA(-3, 0);
  let minD = Infinity; const evF = simular(mF, [A, B], 14, () => { minD = Math.min(minD, Math.hypot(A.x - B.x, A.z - B.z)); });
  ok("dos bots que van de frente no se atraviesan: uno cede, se cruzan a más de 0,58 m y ambos llegan", minD >= 0.58 && evF.filter(e => e.e === "llegada").length >= 2 && Math.hypot(A.x - 3, A.z) < 0.5 && Math.hypot(B.x + 3, B.z) < 0.5, `distancia mínima ${minD.toFixed(2)}, llegadas ${evF.filter(e => e.e === "llegada").map(e => e.id)}`);

  // determinismo
  const corrida = (seed: number) => {
    const r = rngSemilla(seed), bs = [0, 1, 2, 3, 4, 5].map(i => { const k = ["samoyedo", "gata", "robot"][i % 3], g = mReal.grilla(perfilDe(k), true), p = mReal.destinoAlAzar(g, r, { x: 0, z: 0 }, { min: 0 })!; const m = new Marcha(mReal, perfilDe(k), p.x, p.z, 1.6, seed * 10 + i, "b" + i); return m; });
    const dest = (m: Marcha) => { const d = mReal.destinoAlAzar(m.grilla, m.rng, m, { min: 1.5 }); if (d) m.irA(d.x, d.z); };
    for (const m of bs) { m.onEvento = e => { if (e === "llegada") dest(m); }; dest(m); }
    for (let k = 0; k < 20 * 30; k++) for (const m of bs) m.update(DT, otrosDe(bs, m));
    return bs.map(m => `${m.x.toFixed(3)},${m.z.toFixed(3)},${m.yaw.toFixed(3)}`).join("|");
  };
  const c1 = corrida(21), c2 = corrida(21), c3 = corrida(22);
  ok("determinista con semilla: la misma semilla repite el recorrido al milímetro y otra semilla lo cambia", c1 === c2 && c1 !== c3);
  // el prado entero: bots que pasean todo el rato no se meten en ninguna huella ni se quedan pegados
  let adentro = 0, pegados = 0; const seg = 240;
  { const r = rngSemilla(5), bs = Array.from({ length: 12 }, (_, i) => { const k = ["samoyedo", "gata", "robot"][i % 3], g = mReal.grilla(perfilDe(k), true), p = mReal.destinoAlAzar(g, r, { x: 0, z: 0 }, { min: 0 })!; return new Marcha(mReal, perfilDe(k), p.x, p.z, k === "robot" ? 1.25 : 1.9, 100 + i, "b" + i); });
    const dest = (m: Marcha) => { const d = mReal.destinoAlAzar(m.grilla, m.rng, m, { min: 1.5 }); if (d) m.irA(d.x, d.z); };
    const quieto = bs.map(() => 0), pos = bs.map(b => [b.x, b.z]);
    for (const m of bs) { m.onEvento = e => { if (e === "llegada" || e === "desvio") { if (!m.destino) dest(m); } }; dest(m); }
    for (let k = 0; k < seg * 30; k++) { for (const m of bs) m.update(DT, otrosDe(bs, m)); bs.forEach((m, i) => { if (m.alto < 0.05 && m.estado !== "salto" && mReal.dentro(m.x, m.z)) adentro++; if (Math.hypot(m.x - pos[i][0], m.z - pos[i][1]) > 0.01) { quieto[i] = k; pos[i] = [m.x, m.z]; } else if (m.estado === "andando" && k - quieto[i] > 120) pegados++; }); } }
  ok(`12 bots paseando ${seg} s por la escena real: ninguno entra en una huella sólida ni queda más de 4 s empujando sin moverse`, adentro === 0 && pegados === 0, `${adentro} dentro, ${pegados} pegados`);

  await mundoReal(root, ok, eq, desk, sols.length);
}

const radioDe0 = (o: Obstaculo) => (o.huella.k === "c" ? o.huella.r : Math.hypot(o.huella.hx, o.huella.hz));

// ================================================================ el mundo real en un navegador
interface BotInfo { id: string; kind: string; x: number; z: number; dentro: boolean; estado: string; modo: string; atascos: number; alto: number; dropping: boolean }
interface Info { obstaculos: number; solidos: number; tipos: Record<string, number>; stats: Record<string, number>; desk: Huella | null; bots: BotInfo[] }

async function mundoReal(root: string, ok: Ok, eq: Eq, desk: Obstaculo, nSolidos: number) {
  console.log("navegación: el mundo real (3 bots sobre la mesa, 4 temas, trabajo, gracias y reducir movimiento)");
  const exe = findBrowser();
  if (!exe) { console.log("  omitidas  mundo en el navegador: no hay Chrome ni Edge en este equipo"); return; }
  if (!fs.existsSync(path.join(root, "dist", "webview.js"))) { console.log("  omitidas  mundo en el navegador: falta dist/webview.js (npm run build)"); return; }
  const srv = http.createServer((q, r) => {
    const p = path.join(root, decodeURIComponent((q.url ?? "/").split("?")[0]));
    if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": MIME[path.extname(p)] ?? "application/octet-stream" }); fs.createReadStream(p).pipe(r);
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const live: { browser?: Awaited<ReturnType<typeof launchBrowser>>; profile?: string } = {};
  try {
    const br = await launchBrowser(exe, live, () => false, 60_000, "probar la navegación de los bots", true);
    const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}/test/preview.html`;
    const errors: string[] = [];
    const abrir = async (query: string, opts: { reducir?: boolean } = {}) => {
      const page = await br.newPage(); await page.setViewport({ width: 900, height: 600 });
      page.on("pageerror", e => errors.push(String((e as Error).message)));
      if (opts.reducir) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      // la vista previa de prueba no siempre trae todos los botones que el panel espera: los que falten se rellenan para que el mundo arranque
      await page.evaluateOnNewDocument("window.__navFreeze = true");
      await page.evaluateOnNewDocument("document.addEventListener('readystatechange',()=>{if(document.readyState==='interactive'){for(const id of ['bGoalBot']){if(!document.getElementById(id)){const b=document.createElement('button');b.id=id;b.hidden=true;document.body.appendChild(b);}}}})");
      await page.goto(`${base}?${query}`);
      const until = async (what: string, fn: () => Promise<unknown>, ms = 60_000) => { const t0 = Date.now(); for (;;) { try { const v = await fn(); if (v) return v; } catch { /* aún no */ } if (Date.now() - t0 > ms) throw new Error(`no apareció: ${what}`); await sleep(250); } };
      await until("el mundo con sus bots", () => page.evaluate("!!window.__world && window.__world.navInfo().bots.length >= 3"));
      const info = () => page.evaluate("window.__world.navInfo()") as Promise<Info>;
      const sim = (s: number) => page.evaluate(`window.__world.simulate(${s})`);
      return { page, info, sim, until };
    };
    const sdfDesk = (x: number, z: number) => sdf(desk.huella, x, z);
    /** Dentro de algo que no debería: una huella sólida o el agua. Una gata posada sobre una piedra, o en pleno salto, no cuenta (está encima, no dentro). */
    const mal = (b: BotInfo) => b.alto < 0.05 && !['posado', 'salto', 'aterriza', 'prep'].includes(b.estado) && (b.dentro || sdfDesk(b.x, b.z) < 0);
    const POS = "pos=-5.2,-0.5;-5.6,-0.2;-4.8,-0.9";

    // ---- los tres bots colocados DENTRO de la mesa
    {
      const { page, info, sim } = await abrir(`nav&${POS}`);
      const i0 = await info();
      ok("el mapa del mundo real tiene obstáculos y son los de la prueba pura (mismas mallas, mismas huellas; el suelo real solo mueve algún borde)", i0.solidos > 20 && Math.abs(i0.solidos - nSolidos) <= 4 && !!i0.desk && Math.abs((i0.desk as { x: number }).x + 5.2) < 0.1, JSON.stringify({ solidos: i0.solidos, puro: nSolidos }));
      ok("la prueba está bien armada: los 3 bots nacen dentro de la huella del escritorio", i0.bots.every(b => sdfDesk(b.x, b.z) < 0), JSON.stringify(i0.bots.map(b => [b.id, b.x, b.z])));
      let adentroTarde = 0; const inicio = i0.bots.map(b => [b.x, b.z]);
      for (let k = 0; k < 40; k++) { await sim(0.5); const i = await info(); if (k >= 6) adentroTarde += i.bots.filter(mal).length; }
      const i1 = await info();
      ok("tras unos segundos simulados ninguno está dentro de una huella sólida (y no vuelven a entrar durante 20 s más)", i1.bots.every(b => !mal(b)) && adentroTarde === 0, JSON.stringify({ adentroTarde, bots: i1.bots.map(b => [b.id, b.x.toFixed(2), b.z.toFixed(2), b.estado]) }));
      ok("y todos se han movido (los sacó el desatasco al nacer y siguieron paseando)", i1.bots.every((b, k) => Math.hypot(b.x - inicio[k][0], b.z - inicio[k][1]) > 0.5) && i1.stats.rescates >= 3, JSON.stringify(i1.stats));

      // ---- trabajar: llegan por una ruta válida y se paran EN FRENTE del escritorio
      for (const b of i1.bots) await page.evaluate(`window.__world.event({ type: "run:start", botId: ${JSON.stringify(b.id)}, templateId: "x", total: 3, trigger: "manual" })`);
      await sim(20);
      const iw = await info(), puestos = iw.bots.map(b => [b.modo, b.estado, +sdfDesk(b.x, b.z).toFixed(2)]);
      ok("los 3 bots que trabajan quedan quietos EN FRENTE del escritorio (junto a su borde, nunca dentro), cada uno en su puesto", iw.bots.every(b => b.modo === "working" && b.estado === "quieto" && !b.dentro && sdfDesk(b.x, b.z) >= 0.25 && sdfDesk(b.x, b.z) < 1.3) && iw.bots.every((b, k) => iw.bots.every((c, j) => j <= k || Math.hypot(b.x - c.x, b.z - c.z) > 0.55)), JSON.stringify(puestos));
      for (const b of iw.bots) await page.evaluate(`window.__world.event({ type: "run:end", botId: ${JSON.stringify(b.id)}, ok: true })`);
      await sim(6);
      // ---- soltar un bot encima de la mesa (arrastre / otra pradera)
      await page.evaluate(`window.__world.relocate("hom", ${desk.huella.x}, ${desk.huella.z})`); await sim(3);
      const ir = await info();
      ok("al soltar un bot encima de la mesa sale al punto libre más cercano", ir.bots.every(b => !mal(b)), JSON.stringify(ir.bots));

      // ---- las gracias: riega el robot, olfatea el perro, se sube a una piedra la gata
      let st = (await info()).stats, vistos = 0;
      for (let k = 0; k < 90 && !(st.riegos > 0 && st.olfateos > 0 && st.posadas > 0); k++) { await sim(10); const i = await info(); st = i.stats; vistos += i.bots.filter(mal).length; }
      ok("de paso hacen gracias conscientes de lo que tienen alrededor: el robot riega, el perro olfatea y rodea un árbol y la gata se sube a una piedra o cerco bajo (15 min simulados como tope)", st.riegos > 0 && st.olfateos > 0 && st.posadas > 0, JSON.stringify(st));
      ok("mientras tanto nadie se mete en una huella sólida", vistos === 0, String(vistos));
      await page.close();
    }

    // ---- los cuatro temas (y una estación): el mapa se recalcula/conserva y nadie termina dentro
    {
      const { page, info, sim } = await abrir(`nav&${POS}`);
      const base0 = await info();
      for (const [tema, estacion] of [["anime", "ninguna"], ["neon-nocturno", "ninguna"], ["pixel-art", "ninguna"], ["plastilina", "ninguna"], ["anime", "invierno"]]) {
        await page.evaluate(`window.__host.setTheme({ tema: ${JSON.stringify(tema)}, estacion: ${JSON.stringify(estacion)} })`); await sleep(700);
        await sim(12); const i = await info();
        ok(`tema ${tema}${estacion !== "ninguna" ? " + " + estacion : ""}: el mapa tiene obstáculos (${i.solidos}) y ningún bot termina dentro de uno`, i.solidos > 20 && i.solidos === base0.solidos && i.bots.every(b => !mal(b)), JSON.stringify({ solidos: i.solidos, base: base0.solidos, bots: i.bots.map(b => [b.id, b.dentro, b.estado]) }));
      }
      await page.close();
    }

    // ---- «reducir movimiento»: sin saltos ni agua, solo rodea
    {
      const { page, info, sim } = await abrir("nav", { reducir: true });
      let st: Record<string, number> = {}, adentro = 0;
      for (let k = 0; k < 40; k++) { await sim(10); const i = await info(); st = i.stats; adentro += i.bots.filter(mal).length; }
      ok("con reducir movimiento: 400 s simulados sin un solo salto ni gata posada, y nadie dentro de una huella (solo rodea)", st.saltos === 0 && st.posadas === 0 && adentro === 0, JSON.stringify(st));
      const gotas = await page.evaluate("window.__world.drops.filter(d => d.life > 0).length") as number;
      eq("y sin partículas de agua", gotas, 0);
      await page.close();
    }
    ok("sin errores de JavaScript en la página durante todo el recorrido", errors.length === 0, errors.slice(0, 3).join(" | "));
  } catch (e) {
    ok("mundo en el navegador: recorrido completo", false, String((e as Error).message ?? e));
  } finally {
    if (live.browser) await closeBrowser(live.browser);
    if (live.profile) await rmProfile(live.profile);
    await new Promise<void>(r => { srv.close(() => r()); srv.closeAllConnections?.(); });
  }
}
