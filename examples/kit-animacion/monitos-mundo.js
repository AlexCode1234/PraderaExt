// Escena de 5 s (2d): Nico camina, toma un regalo y se lo ofrece a Mishi; ella se sorprende y celebran. Mundo con paralaje, pelota que cae y robot de fondo.
PK.cuadro(ctx, t, w, h, paleta);
var M = PK.mundo, s = w / 1080, suelo = h * 0.8, R = PK.RNG("confeti");
M.cielo("#8fd3ff", "#fff3d6");
M.sol(w * 0.8, h * 0.2, 90 * s);
M.nubes(h * 0.17, 4, "rgba(255,255,255,0.92)", 45, "a");
var cam = PK.empuje(0.2, 4.6, [w * 0.55, h * 0.66], 1.1);
PK.camara(cam.cx, cam.cy, cam.zoom);
M.colinas(h * 0.6, "#a8d98a", 70, "lejos", t * 25);
PK.personaje("monito-c").tam(150 * s).camina(t, { de: [-120, h * 0.64], a: [w + 120, h * 0.64], t0: 0, t1: 6 }).dibujar();
M.colinas(h * 0.67, "#86c464", 45, "cerca", t * 50);
M.suelo(suelo, "#6aa84f");
M.arbol(w * 0.13, suelo, 1.35 * s);
M.casa(w * 0.93, suelo, 1.05 * s, "#f3ead6", "#d4382c");
// pelota que cae del árbol y rebota (física en forma cerrada + aplastar en cada golpe)
var c = PK.fisica.caida(t, 0.5, suelo - 300 * s, suelo - 34 * s, { rebote: 0.5 }), k = PK.fisica.impacto(t, c.golpes, 0.12);
PK.aplastar(w * 0.2, suelo, k * 0.6, function () { PK.prop.pelota(w * 0.2, c.y, 34 * s, "#ec7a4f", { rot: t * 4 }); });
// Nico
var nico = PK.personaje("monito-a", { paleta: PK.paletaDesde("monito-a", paleta, "acento") }).tam(600 * s), xN = w * 0.34, regalo = [w * 0.47, suelo], info;
if (t < 1.8) info = nico.camina(t, { de: [w * 0.12, suelo], a: [xN, suelo], t0: 0.05, t1: 1.8 }).dibujar();
else if (t < 2.7) info = nico.en(xN, suelo).mira(1).accion("tomar", t - 1.8, { objeto: [regalo[0], suelo - 60 * s], tAgarre: 0.45 }).dibujar();
else if (t < 3.8) info = nico.en(xN, suelo).mira(1).accion("tomar", 0.9, { objeto: [regalo[0], suelo - 60 * s], tAgarre: 0.45 }).mezcla("apuntar", t - 2.7, PK.EZ.io((t - 2.7) / 0.35), { a: [w * 0.7, suelo - 330 * s] }).expresion("feliz").dibujar();
else info = nico.en(xN, suelo).mira(1).accion("celebrar", t - 3.8).dibujar();
// el regalo: en el suelo, después en la mano; a los 3,8 s se abre (estallido + confeti)
var g = t < 2.25 ? regalo : t < 3.8 ? [info.manoFrente[0] + 10 * s, info.manoFrente[1] + 55 * s] : [w * 0.52, suelo - 170 * s];
if (t < 3.8) PK.prop.regalo(g[0], g[1], 125 * s, "#8c7ad8", "#f6cf55");
else {
  var e = t - 3.8;
  PK.estallido(g[0], g[1], 30 * s + e * 160 * s, 80 * s + e * 260 * s, { c: "#f6cf55", w: 7 * s, n: 14, al: Math.max(0, 1 - e * 1.4) });
  for (var i = 0; i < 40; i++) { var p = PK.fisica.tiro(t, 3.8, g, [R.r(-700, 700) * s, R.r(-1500, -700) * s], 2200 * s); var col = ["#ec7a4f", "#f6cf55", "#3f9f9a", "#f3a3bf", "#4c6fb5"][i % 5]; ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(e * R.r(4, 12)); ctx.fillStyle = col; ctx.fillRect(-9 * s, -5 * s, 18 * s, 10 * s); ctx.restore(); }
}
// Mishi: habla, se sorprende con el regalo y celebra
var mi = PK.personaje("monito-b").tam(560 * s).en(w * 0.75, suelo).mira(-1);
if (t < 1.9) mi.accion("hablar", t, { texto: "hola nico que traes" }).expresion("feliz");
else if (t < 3.0) mi.accion("quieto", t).ojos("lado").expresion("pensativo");
else if (t < 3.85) mi.accion("sorpresa", t - 3.0);
else mi.accion("sorpresa", 0.85).mezcla("celebrar", t - 3.85, PK.EZ.io((t - 3.85) / 0.3));
mi.dibujar();
PK.pantalla();
if (t > 0.3 && t < 1.9) PK.papel.etiqueta("¡Hola!", w * 0.72, h * 0.4, 70 * s, { s: PK.pop(0.3) * (t > 1.7 ? 1 - PK.ev(1.7, 0.2) : 1), rot: 0.04 });
