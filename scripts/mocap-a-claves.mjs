// Movimiento REAL para el rig 2D: lee clips ASF/AMC de la CMU Graphics Lab Motion Capture Database (media/models/mocap, ver FUENTE.md),
// hace la cinemática directa en 3D, proyecta a la vista lateral (adelante / arriba) y a la lateral del cuerpo (para 3/4 y frente) y
// saca CURVAS CLAVE normalizadas por el largo de la pierna: ciclo de caminar y de correr (promedio de varios pasos, fase 0 = talón izquierdo
// apoya), salto (agache → despegue → cima → aterrizaje → recupera), saludo, sentarse y empujar. Escribe la tabla dentro de
// media/video/pradera-kit.js entre las marcas «mocap:generado» (la caja no tiene red: la tabla viaja con el kit).
//   node scripts/mocap-a-claves.mjs [--seco]   (--seco = solo imprime el resumen)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirMocap = path.join(root, "media", "models", "mocap"), kit = path.join(root, "media", "video", "pradera-kit.js");
const seco = process.argv.includes("--seco");

// ------------------------------------------------------------------ álgebra 3x3
const D2R = Math.PI / 180;
const mul = (A, B) => { const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i][j] += A[i][k] * B[k][j]; return C; };
const mv = (A, v) => [0, 1, 2].map(i => A[i][0] * v[0] + A[i][1] * v[1] + A[i][2] * v[2]);
const tr = A => [0, 1, 2].map(i => [0, 1, 2].map(j => A[j][i]));
const Rx = a => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Ry = a => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const Rz = a => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
/** Euler estático XYZ (el de la ASF): R = Rz · Ry · Rx. */
const euler = (x, y, z) => mul(Rz(z * D2R), mul(Ry(y * D2R), Rx(x * D2R)));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], esc = (a, k) => a.map(x => x * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = a => Math.hypot(a[0], a[1], a[2]), uni = a => esc(a, 1 / (norm(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ------------------------------------------------------------------ ASF / AMC
function leerAsf(txt) {
  const huesos = {}, hijos = { root: [] }; let sec = "", cur = null, raiz = { orden: [], axis: [0, 0, 0] };
  for (const linea of txt.split(/\r?\n/)) {
    const l = linea.trim(); if (!l || l.startsWith("#")) continue;
    if (l.startsWith(":")) { sec = l.split(/\s+/)[0]; continue; }
    const p = l.split(/\s+/);
    if (sec === ":root") { if (p[0] === "order") raiz.orden = p.slice(1); if (p[0] === "orientation") raiz.axis = p.slice(1, 4).map(Number); }
    if (sec === ":bonedata") {
      if (p[0] === "begin") cur = { dof: [] }; else if (p[0] === "end") { huesos[cur.name] = cur; hijos[cur.name] = []; cur = null; }
      else if (cur) {
        if (p[0] === "name") cur.name = p[1]; else if (p[0] === "direction") cur.dir = p.slice(1, 4).map(Number); else if (p[0] === "length") cur.len = +p[1];
        else if (p[0] === "axis") cur.axis = p.slice(1, 4).map(Number); else if (p[0] === "dof") cur.dof = p.slice(1);
      }
    }
    if (sec === ":hierarchy" && p[0] !== "begin" && p[0] !== "end") for (const h of p.slice(1)) (hijos[p[0]] ||= []).push(h);
  }
  for (const h of Object.values(huesos)) { h.C = euler(...h.axis); h.Ci = tr(h.C); }
  const Cr = euler(...raiz.axis); raiz.C = Cr; raiz.Ci = tr(Cr);
  return { huesos, hijos, raiz };
}
function leerAmc(txt) {
  const cuadros = []; let cur = null;
  for (const linea of txt.split(/\r?\n/)) {
    const l = linea.trim(); if (!l || l.startsWith("#") || l.startsWith(":")) continue;
    if (/^\d+$/.test(l)) { cur = {}; cuadros.push(cur); continue; }
    if (cur) { const p = l.split(/\s+/); cur[p[0]] = p.slice(1).map(Number); }
  }
  return cuadros;
}
/** Posiciones 3D (inicio y fin) de cada hueso en un cuadro. */
function fk(asf, c) {
  const { huesos, hijos, raiz } = asf, pos = {}, r = c.root || [0, 0, 0, 0, 0, 0];
  const v = {}; raiz.orden.forEach((k, i) => { v[k] = r[i]; });
  const M0 = mul(raiz.C, mul(euler(v.RX || 0, v.RY || 0, v.RZ || 0), raiz.Ci)), P0 = [v.TX || 0, v.TY || 0, v.TZ || 0];
  pos.root = { ini: P0, fin: P0 };
  const visita = (nombre, Mp, Pp) => {
    for (const h of hijos[nombre] || []) {
      const b = huesos[h], val = c[h] || [], a = { rx: 0, ry: 0, rz: 0 }; b.dof.forEach((d, i) => { a[d] = val[i] || 0; });
      const M = mul(Mp, mul(b.C, mul(euler(a.rx, a.ry, a.rz), b.Ci))), fin = add(Pp, esc(mv(M, b.dir), b.len));
      pos[h] = { ini: Pp, fin }; visita(h, M, fin);
    }
  };
  visita("root", M0, P0);
  return pos;
}
function cargar(clip) {
  const sujeto = clip.split("_")[0], asf = leerAsf(fs.readFileSync(path.join(dirMocap, sujeto + ".asf"), "utf8"));
  const cuadros = leerAmc(fs.readFileSync(path.join(dirMocap, clip + ".amc"), "utf8")).map(c => fk(asf, c));
  const L = asf.huesos.lfemur.len + asf.huesos.ltibia.len;
  return { clip, cuadros, L, fps: 120 };
}

// ------------------------------------------------------------------ medidas 2D por cuadro
const ARRIBA = [0, 1, 0];
/** Ejes del cuerpo (adelante, izquierda) desde la pelvis; `adelanteFijo` para clips que avanzan (dirección del recorrido). */
function ejes(p, adelanteFijo) {
  const izq0 = sub(p.lhipjoint.fin, p.rhipjoint.fin); izq0[1] = 0;
  let ad = adelanteFijo || uni(cross(uni(izq0), ARRIBA));
  ad = uni([ad[0], 0, ad[2]]); const izq = uni(cross(ARRIBA, ad));
  return { ad, izq };
}
const ang = (f, dn) => Math.atan2(f, dn);                     // ángulo desde «colgando» hacia adelante
function medir(p, E, L) {
  const cad = esc(add(p.lhipjoint.fin, p.rhipjoint.fin), 0.5), proj = v => [dot(v, E.ad), dot(v, ARRIBA), dot(v, E.izq)];   // [adelante, arriba, izquierda]
  const pecho = p.thorax.fin, cuello = p.lowerneck.ini, cabeza = p.head.fin;
  const t = proj(sub(pecho, cad)), lean = Math.atan2(t[0], t[1]);
  const h = proj(sub(cabeza, cuello)), cab = Math.atan2(h[0], h[1]) - lean;
  const brazo = (lado, fuera) => {
    const u = proj(sub(p[lado + "humerus"].fin, p[lado + "humerus"].ini)), f = proj(sub(p[lado + "radius"].fin, p[lado + "radius"].ini));
    const a = ang(u[0], -u[1]), a2 = ang(f[0], -f[1]), b = Math.asin(Math.max(-1, Math.min(1, fuera * u[2] / (norm(u) || 1)))), b2 = Math.asin(Math.max(-1, Math.min(1, fuera * f[2] / (norm(f) || 1))));
    return { h: a - lean, c: a2 - a, ab: b, cab: b2 - b, frontal: Math.atan2(fuera * f[2], f[1]) };
  };
  const pie = lado => { const q = proj(sub(p[lado + "tibia"].fin, cad)), dedo = proj(sub(p[lado + "foot"].fin, p[lado + "tibia"].fin)); return { x: q[0] / L, alto: p[lado + "tibia"].fin[1] / L, lat: q[2] / L, pitch: Math.atan2(dedo[1], dedo[0]) }; };
  const muslo = lado => { const u = proj(sub(p[lado + "femur"].fin, p[lado + "femur"].ini)), s = proj(sub(p[lado + "tibia"].fin, p[lado + "tibia"].ini)); const a = ang(u[0], -u[1]); return { p: a, r: ang(s[0], -s[1]) - a }; };
  const hipW = norm(sub(p.lhipjoint.fin, p.rhipjoint.fin)), shW = norm(sub(p.lhumerus.ini, p.rhumerus.ini));
  return {
    cadAlto: cad[1] / L, cadAd: dot(cad, E.ad) / L, lean, cab,
    bFr: brazo("l", 1), bFo: brazo("r", -1), pieFr: pie("l"), pieFo: pie("r"), mFr: muslo("l"), mFo: muslo("r"),
    cadera: Math.asin(Math.max(-1, Math.min(1, (p.lhipjoint.fin[1] - p.rhipjoint.fin[1]) / hipW))),
    hombros: Math.asin(Math.max(-1, Math.min(1, (p.lhumerus.ini[1] - p.rhumerus.ini[1]) / shW))),
    giro: Math.atan2(dot(sub(p.lhumerus.ini, p.rhumerus.ini), E.ad), dot(sub(p.lhumerus.ini, p.rhumerus.ini), E.izq)) - Math.atan2(dot(sub(p.lhipjoint.fin, p.rhipjoint.fin), E.ad), dot(sub(p.lhipjoint.fin, p.rhipjoint.fin), E.izq)),
  };
}
const suavizar = (xs, k) => xs.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(xs.length - 1, i + k); j++) { s += xs[j]; n++; } return s / n; });
const r3 = x => Math.round(x * 1000) / 1000;
/** Remuestrea una serie (por índice fraccional) a n puntos entre i0 e i1. */
const muestra = (xs, i0, i1, n, cerrado) => Array.from({ length: n }, (_, k) => { const f = i0 + (i1 - i0) * k / (cerrado ? n : n - 1), a = Math.floor(f), u = f - a; return xs[Math.min(xs.length - 1, a)] * (1 - u) + xs[Math.min(xs.length - 1, a + 1)] * u; });
const media = xs => xs.reduce((s, x) => s + x, 0) / xs.length;

// ------------------------------------------------------------------ ciclos (caminar, correr)
function ciclo(clips, N, recorta, contacto) {
  // varios clips del mismo sujeto: se juntan todos los pasos completos (talón izquierdo → talón izquierdo)
  const datos = clips.map(clip => {
    const { cuadros, L, fps } = cargar(clip);
    const d = sub(cuadros[cuadros.length - 1].root.fin, cuadros[0].root.fin), adelante = uni([d[0], 0, d[2]]);
    const M = cuadros.map(p => medir(p, ejes(p, adelante), L)), xr = suavizar(M.map(m => m.pieFr.x), 4), mx = media(xr);
    const minD = Math.round(fps * 0.4), picos = [];
    for (let i = 1; i < xr.length - 1; i++) if (xr[i] >= xr[i - 1] && xr[i] >= xr[i + 1] && xr[i] > mx) { if (picos.length && i - picos[picos.length - 1] < minD) { if (xr[i] > xr[picos[picos.length - 1]]) picos[picos.length - 1] = i; } else picos.push(i); }
    let ciclos = []; for (let k = 0; k + 1 < picos.length; k++) ciclos.push([picos[k], picos[k + 1]]);
    if (recorta && ciclos.length > 2) ciclos = ciclos.slice(1, -1);                // fuera el arranque y la frenada
    const sFr = Math.min(...M.map(m => m.pieFr.alto)), sFo = Math.min(...M.map(m => m.pieFo.alto)), cadMed = media(M.map(m => m.cadAlto));
    return { M, fps, ciclos, sFr, sFo, cadMed };
  });
  const todos = datos.flatMap(D => D.ciclos.map(c => ({ D, a: c[0], b: c[1] })));
  if (!todos.length) throw new Error(clips + ": no encuentro pasos completos");
  const canal = fn => { const cs = todos.map(({ D, a, b }) => muestra(D.M.map(m => fn(m, D)), a, b, N, true)); return cs[0].map((_, k) => r3(media(cs.map(c => c[k])))); };
  const prom = fn => r3(media(todos.map(fn)));
  return {
    clip: clips.join("+"), ciclos: todos.length, duracion: prom(({ D, a, b }) => (b - a) / D.fps), zancada: prom(({ D, a, b }) => D.M[b].cadAd - D.M[a].cadAd),
    apoyo: prom(({ D, a, b }) => { let n = 0; for (let i = a; i < b; i++) if (D.M[i].pieFr.alto - D.sFr < contacto) n++; return n / (b - a); }),
    pieFr: { x: canal(m => m.pieFr.x), y: canal((m, D) => -(m.pieFr.alto - D.sFr)), pitch: canal(m => m.pieFr.pitch), lat: prom(({ D, a }) => D.M[a].pieFr.lat) },
    pieFo: { x: canal(m => m.pieFo.x), y: canal((m, D) => -(m.pieFo.alto - D.sFo)), pitch: canal(m => m.pieFo.pitch), lat: prom(({ D, a }) => D.M[a].pieFo.lat) },
    dy: canal((m, D) => -(m.cadAlto - D.cadMed)), lean: canal(m => m.lean), cab: canal(m => m.cab),
    hFr: canal(m => m.bFr.h), cFr: canal(m => m.bFr.c), hFo: canal(m => m.bFo.h), cFo: canal(m => m.bFo.c),
    cad: canal(m => m.cadera), hom: canal(m => m.hombros), giro: canal(m => m.giro),
  };
}

// ------------------------------------------------------------------ salto (no cíclico)
function salto(clip, N) {
  const { cuadros, L, fps } = cargar(clip), M = cuadros.map(p => medir(p, ejes(p), L));
  const alto = suavizar(M.map(m => m.cadAlto), 3), pies = M.map(m => Math.min(m.pieFr.alto, m.pieFo.alto)), suelo = Math.min(...pies.slice(0, Math.round(fps)));
  const parado = media(alto.slice(0, Math.round(fps * 0.3)));
  let despegue = pies.findIndex((p, i) => i > 10 && p - suelo > 0.06); if (despegue < 0) throw new Error(clip + ": no encuentro el despegue");
  while (despegue > 0 && pies[despegue - 1] - suelo > 0.015) despegue--;
  let aterriza = despegue + 5; while (aterriza < pies.length - 1 && pies[aterriza] - suelo > 0.015) aterriza++;
  let cima = despegue; for (let i = despegue; i < aterriza; i++) if (alto[i] > alto[cima]) cima = i;
  let agache = despegue; for (let i = despegue; i > Math.max(0, despegue - fps * 1.2); i--) if (alto[i] < alto[agache]) agache = i;
  let iniAg = agache; while (iniAg > 0 && parado - alto[iniAg] > 0.01) iniAg--;
  let caida = aterriza; for (let i = aterriza; i < Math.min(alto.length, aterriza + fps * 0.8); i++) if (alto[i] < alto[caida]) caida = i;
  let fin = caida; while (fin < alto.length - 1 && parado - alto[fin] > 0.01 && fin < caida + fps) fin++;
  const i0 = iniAg, i1 = fin, t = k => r3((i0 + (i1 - i0) * k / (N - 1) - despegue) / fps), serie = fn => muestra(M.map(fn), i0, i1, N).map(r3);
  return {
    clip, N, t: Array.from({ length: N }, (_, k) => t(k)),
    fases: { agache: r3((iniAg - despegue) / fps), fondo: r3((agache - despegue) / fps), despegue: 0, cima: r3((cima - despegue) / fps), aterriza: r3((aterriza - despegue) / fps), caida: r3((caida - despegue) / fps), fin: r3((fin - despegue) / fps) },
    altura: r3(alto[cima] - parado), agacheMax: r3(parado - alto[agache]), caidaMax: r3(parado - alto[caida]),
    dy: serie(m => -(m.cadAlto - parado)), lean: serie(m => m.lean), cab: serie(m => m.cab),
    hFr: serie(m => m.bFr.h), cFr: serie(m => m.bFr.c), hFo: serie(m => m.bFo.h), cFo: serie(m => m.bFo.c),
    pFr: serie(m => m.mFr.p), rFr: serie(m => m.mFr.r), pFo: serie(m => m.mFo.p), rFo: serie(m => m.mFo.r),
  };
}

// ------------------------------------------------------------------ saludo: brazo arriba + antebrazo que oscila
function saludo(clip) {
  const { cuadros, L, fps } = cargar(clip), M = cuadros.map(p => medir(p, ejes(p), L));
  const altoL = cuadros.map(p => p.lradius.fin[1] / L), altoR = cuadros.map(p => p.rradius.fin[1] / L);
  const lado = Math.max(...altoL) > Math.max(...altoR) ? "bFr" : "bFo", alto = suavizar(lado === "bFr" ? altoL : altoR, 3), top = Math.max(...alto), base = media(alto.slice(0, 8));
  const nivel = k => alto.findIndex(a => a > base + (top - base) * k), i0 = nivel(0.85), i1 = alto.length - 1 - [...alto].reverse().findIndex(a => a > base + (top - base) * 0.85);
  const osc = suavizar(M.map(m => m[lado].frontal), 5).slice(i0, i1), m0 = media(osc);
  let medio = 0, estado = 0; for (const v of osc) { const s2 = v > m0 + 0.04 ? 1 : v < m0 - 0.04 ? -1 : 0; if (s2 && s2 !== estado) { if (estado) medio++; estado = s2; } }
  if (process.env.DBG) console.log(osc.filter((_, k) => k % 6 === 0).map(v => v.toFixed(2)).join(" "));
  const dur = (i1 - i0) / fps, orden = [...osc].sort((a, b) => a - b), tramo = fn => r3(media(M.slice(i0, i1).map(fn)));
  return { clip, brazo: lado === "bFr" ? "frente" : "fondo", subida: r3((i0 - nivel(0.1)) / fps), baja: r3((nivel(0.1) >= 0 ? (alto.length - 1 - [...alto].reverse().findIndex(a => a > base + (top - base) * 0.1)) - i1 : 0) / fps), sostiene: r3(dur), frecuencia: r3(medio / 2 / dur), amplitud: r3((orden[Math.floor(orden.length * 0.9)] - orden[Math.floor(orden.length * 0.1)]) / 2), h: tramo(m => m[lado].h), ab: tramo(m => m[lado].ab), c: tramo(m => m[lado].c), cab: tramo(m => m[lado].cab), lean: tramo(m => m.lean), cabeza: tramo(m => m.cab) };
}

// ------------------------------------------------------------------ sentarse y levantarse: curvas por tiempo normalizado
function sentarse(clip, N) {
  const { cuadros, L, fps } = cargar(clip), M = cuadros.map(p => medir(p, ejes(p), L)), alto = suavizar(M.map(m => m.cadAlto), 6);
  const parado = Math.max(...alto.slice(0, Math.round(fps * 0.6))), sentado = Math.min(...alto), baja = parado - sentado;
  const i0 = alto.findIndex(a => parado - a > baja * 0.03), i1 = alto.findIndex((a, i) => i > i0 && parado - a > baja * 0.97);
  const j0 = alto.findIndex((a, i) => i > i1 && parado - a < baja * 0.97), j1 = alto.findIndex((a, i) => i > j0 && parado - a < baja * 0.03);
  const tramo = (a, b) => { const ad0 = M[a].cadAd, serie = fn => muestra(M.map(fn), a, b, N).map(r3); return { duracion: r3((b - a) / fps), dy: serie(m => parado - m.cadAlto), atras: serie(m => m.cadAd - ad0), lean: serie(m => m.lean), cab: serie(m => m.cab), pFr: serie(m => m.mFr.p), rFr: serie(m => m.mFr.r), hFr: serie(m => m.bFr.h), cFr: serie(m => m.bFr.c) }; };
  return { clip, N, baja: r3(baja), sentarse: tramo(i0, i1), levantarse: j0 > 0 && j1 > j0 ? tramo(j0, j1) : null };
}

// ------------------------------------------------------------------ empujar (escoba): inclinación y brazos adelante, golpes por segundo
function empujar(clip) {
  const { cuadros, L, fps } = cargar(clip), M = cuadros.map(p => medir(p, ejes(p), L));
  const x = suavizar(M.map(m => m.bFr.h), 6), mx = media(x); let cruces = 0; for (let i = 1; i < x.length; i++) if ((x[i - 1] - mx) * (x[i] - mx) < 0) cruces++;
  const orden = [...M.map(m => m.lean)].sort((a, b) => a - b), q = k => orden[Math.floor(orden.length * k)];
  return { clip, lean: r3(q(0.5)), leanMax: r3(q(0.9)), hFr: r3(media(M.map(m => m.bFr.h))), cFr: r3(media(M.map(m => m.bFr.c))), hFo: r3(media(M.map(m => m.bFo.h))), cFo: r3(media(M.map(m => m.bFo.c))), frecuencia: r3(cruces / 2 / (M.length / fps)) };
}

// ------------------------------------------------------------------ armar la tabla
const MOCAP = {
  fuente: "CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu (NSF EIA-0196217). Curvas derivadas por scripts/mocap-a-claves.mjs.",
  caminar: ciclo(["16_15"], 24, true, 0.035), correr: ciclo(["16_35", "16_36", "35_17"], 24, false, 0.06), saltar: salto("16_01", 28), saludar: saludo("141_16"), sentarse: sentarse("143_18", 16), empujar: empujar("143_28"),
};
const json = JSON.stringify(MOCAP);
console.log(JSON.stringify({ caminar: { ciclos: MOCAP.caminar.ciclos, duracion: MOCAP.caminar.duracion, zancada: MOCAP.caminar.zancada, apoyo: MOCAP.caminar.apoyo }, correr: { ciclos: MOCAP.correr.ciclos, duracion: MOCAP.correr.duracion, zancada: MOCAP.correr.zancada, apoyo: MOCAP.correr.apoyo }, saltar: MOCAP.saltar.fases, alturaSalto: MOCAP.saltar.altura, agache: MOCAP.saltar.agacheMax, saludo: MOCAP.saludar, sentarse: { baja: MOCAP.sentarse.baja, baja_s: MOCAP.sentarse.sentarse.duracion, sube_s: MOCAP.sentarse.levantarse && MOCAP.sentarse.levantarse.duracion, lean: MOCAP.sentarse.sentarse.lean, leanSube: MOCAP.sentarse.levantarse && MOCAP.sentarse.levantarse.lean }, empujar: MOCAP.empujar, bytes: json.length }, null, 1));
if (seco) process.exit(0);
const src = fs.readFileSync(kit, "utf8"), A = "/* <mocap:generado> */", B = "/* </mocap:generado> */", i = src.indexOf(A), j = src.indexOf(B);
if (i < 0 || j < i) throw new Error("pradera-kit.js no tiene las marcas " + A + " … " + B);
fs.writeFileSync(kit, src.slice(0, i + A.length) + "\n  var MOCAP = " + json + ";\n  " + src.slice(j));
console.log("tabla escrita en", path.relative(root, kit), json.length, "bytes");
