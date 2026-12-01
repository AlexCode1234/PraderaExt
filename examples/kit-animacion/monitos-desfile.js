// Escena de 5 s (2d): seis monitos del rig v2 (curvas de mocap) en dos filas: caminan con los pies plantados, saltan con anticipación medida, saludan y celebran.
PK.cuadro(ctx, t, w, h, paleta);
var M = PK.mundo, s = w / 1080, atras = h * 0.6, frente = h * 0.83;
M.cielo("#9fdcff", "#fff1d0");
M.sol(w * 0.82, h * 0.13, 80 * s);
M.nubes(h * 0.12, 4, "rgba(255,255,255,0.92)", 40, "d");
var cam = PK.empuje(0, 5, [w * 0.5, h * 0.68], 1.05);
PK.camara(cam.cx, cam.cy, cam.zoom);
M.colinas(h * 0.5, "#b5e09a", 60, "lejos", t * 20);
M.colinas(h * 0.56, "#93cc6e", 40, "medio", t * 35);
M.suelo(atras + 6 * s, "#7fbf5c", false);
M.arbol(w * 0.04, atras + 6 * s, 1.0 * s);
// plan por personaje: tramos {c: "camina", de, a} o {c: acción, x, mira, o}; cada tramo vale de t0 a t1 (x en fracción del ancho)
function actuar(id, tam, y, plan) {
  var m = PK.personaje(id, { clave: id + Math.round(y) }).tam(tam * s), p = plan[plan.length - 1];
  for (var i = 0; i < plan.length; i++) if (t < plan[i][1]) { p = plan[i]; break; }
  var o = p[3];
  if (p[2] === "camina") m.camina(t, { de: [o.de * w, y], a: [o.a * w, y], t0: p[0], t1: p[1] });
  else m.en(o.x * w, y).mira(o.mira || 1).accion(p[2], t - p[0], o);
  if (o.capa && t > o.capa[1]) m.capa(o.capa[0], t - o.capa[1]);
  return m.dibujar();
}
actuar("monito-g", 360, atras, [[0, 2, "camina", { de: 0.08, a: 0.28 }], [2, 9, "celebrar", { x: 0.28 }]]);
actuar("monito-f", 360, atras, [[0, 1.1, "camina", { de: 0.42, a: 0.5 }], [1.1, 2.4, "saltar", { x: 0.5, alto: 26 }], [2.4, 5, "camina", { de: 0.5, a: 0.64 }]]);
actuar("monito-c", 360, atras, [[0, 2.6, "camina", { de: 0.96, a: 0.84 }], [2.6, 9, "saludar", { x: 0.84, mira: -1 }]]);
M.suelo(frente + 4 * s, "#6aa84f");
actuar("monito-a", 500, frente, [[0, 1.5, "camina", { de: 0.12, a: 0.28 }], [1.5, 2.8, "saltar", { x: 0.28, alto: 30 }], [2.8, 4.3, "camina", { de: 0.28, a: 0.4 }], [4.3, 9, "saludar", { x: 0.4 }]]);
actuar("monito-e", 500, frente, [[0, 2.2, "camina", { de: 0.72, a: 0.62 }], [2.2, 3.5, "saltar", { x: 0.62, mira: -1, alto: 26 }], [3.5, 9, "hablar", { x: 0.62, mira: -1, texto: "que salto mas lindo" }]]);
actuar("monito-b", 460, frente, [[0, 1.6, "quieto", { x: 0.9, mira: -1 }], [1.6, 2.3, "sorpresa", { x: 0.9, mira: -1 }], [2.3, 9, "celebrar", { x: 0.9, mira: -1, periodo: 0.7 }]]);
PK.pantalla();
PK.papel.etiqueta("rig 2D v2", w * 0.5, h * 0.24, 64 * s, { s: PK.pop(0.2), rot: -0.03 });
