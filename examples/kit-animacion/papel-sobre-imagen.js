// Escena de 5 s (2d): papel recortado SOBRE una foto, en movimiento TODO el tiempo. La foto avanza (paneo + zoom); la chispa grande recorre la foto
// girando sus rayos y señala con una flecha gruesa que se escribe, late y se vuelve a escribir; banderines que se mecen arriba; papeles que caen girando;
// un busto que rebota y reacciona; una etiqueta escrita a mano que cuelga y se balancea.
PK.cuadro(ctx, t, w, h, paleta);
var P = PK.papel, s = w / 1080, T = PK.TAU;
PK.camara(w / 2 + 70 * s * Math.sin(t * 0.9), h / 2 - 40 * s * t / 5, 1.06 + 0.1 * t / 5);
if (!PK.dibujarImagen("~/Pradera/video-diario/2026-11-20-escena-1.png", -80 * s, -80 * s, w + 160 * s, h + 160 * s)) { ctx.fillStyle = paleta.fondo; ctx.fillRect(0, 0, w, h); }
PK.pantalla();
ctx.fillStyle = "rgba(251,246,234,0.16)"; ctx.fillRect(0, 0, w, h);
// banderines de papel que se mecen (cuerda arriba)
var cols = [P.PAL.orange, P.PAL.yellow, P.PAL.teal, P.PAL.pink, P.PAL.blue];
for (var i = 0; i < 7; i++) {
  var bx = w * (0.06 + i * 0.148), by = 300 * s + Math.sin(i * 0.9) * 20 * s, a = 0.32 * Math.sin(t * 4.2 + i * 0.8), L = 120 * s;
  P.recorte(PK.rotar([[bx - 46 * s, by], [bx + 46 * s, by], [bx, by + L]], bx, by, a), cols[i % 5], { key: "ban" + i, sb: 5, sy: 4 });
}
PK.tinta([[-20, 300 * s], [w * 0.5, 330 * s], [w + 20, 300 * s]], { w: 5 * s, color: P.PAL.ink, key: "cuerda" });
// papeles que caen girando (siempre hay varios cruzando la pantalla)
var R = PK.RNG("caen");
for (var k = 0; k < 9; k++) {
  var per = R.r(1.6, 2.6), fase = R.r(0, per), u = ((t + fase) % per) / per, x = R.r(0.05, 0.95) * w + Math.sin(t * 3 + k) * 60 * s, y = -120 * s + u * (h + 240 * s), r = R.r(40, 70) * s;
  P.recorte(PK.rotar(P.rect(x - r, y - r * 0.6, r * 2, r * 1.2, 6), x, y, t * R.r(3, 6) + k), cols[k % 5], { key: "cae" + k, sb: 6, grain: 0.6 });
}
// la chispa grande recorre la foto y señala
var cx = w * (0.62 + 0.18 * Math.sin(t * 1.3)), cy = h * (0.36 + 0.06 * Math.sin(t * 2.6));
P.chispa(cx, cy, 175 * s, { animo: Math.sin(t * 2) > 0.3 ? "wow" : "feliz", rayos: 10, rot: t * 1.6, key: "chispa" });
// flecha gruesa: se escribe en 1,2 s, late y se vuelve a escribir
var ciclo = (t % 2.4) / 2.4, A = [[cx - 150 * s, cy + 80 * s], [w * 0.5, h * 0.52], [w * 0.34, h * 0.58]];
PK.tinta(PK.remuestrear(A, false, 20), { color: "#fbf6ea", w: (24 + 8 * Math.sin(t * 9)) * s, frac: PK.EZ.o3(Math.min(1, ciclo * 2)), key: "flecha", double: true });
if (ciclo > 0.5) { var pf = A[2]; PK.estallido(pf[0], pf[1], 50 * s, (90 + 160 * (ciclo - 0.5)) * s, { c: "#f6cf55", w: 9 * s, n: 12, key: "imp", rot: t * 2 }); }
// franja de abajo y busto que rebota y reacciona
P.recorte(P.rect(-40, h - 360 * s + 14 * s * Math.sin(t * 5), w + 80, 420 * s, 0), P.PAL.navy, { key: "tiraB", tear: 3, crayon: "#3a4a8a" });
var by = h - 160 * s - Math.abs(Math.sin(t * 4.5)) * 70 * s, bx2 = w * 0.25;
ctx.save(); ctx.translate(bx2, by); ctx.rotate(0.12 * Math.sin(t * 3.1)); ctx.translate(-bx2, -by);
P.persona(bx2, by, 1.15 * s, { animo: Math.sin(t * 2) > 0.3 ? "wow" : "feliz", polera: P.PAL.teal, poleraPat: P.pat.puntos("rgba(255,255,255,0.35)", 5 * s, 22 * s), key: "busto", lentes: true });
ctx.restore();
// etiqueta escrita a mano que cuelga y se balancea
P.etiqueta("¡mira esto!", w * 0.68, h - 220 * s, 86 * s, { s: PK.pop(0.4, 0.3), rot: 0.14 * Math.sin(t * 3.6), frac: PK.ev(0.55, 0.7) });
PK.grano({ al: 0.5 });
