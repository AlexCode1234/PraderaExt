// Estilo «limpio», capítulo 1/3 (3,4 s): «tu documento ENTRA a la caja». Diorama de cartulina: el documento cae, estira, la caja lo traga (aplaste + smear),
// los banderines se mecen con follow-through, el contador de páginas sube con expo-out y todo aterriza en una pose quieta antes del corte.
var L = PK.estilo("limpio"); PK.cuadro(ctx, t, w, h, paleta);
var F = L.escenario("rosa"), s = w / 1080, cx = w * 0.5, piso = F.suelo, golpe = 1.3;
L.banderines(70 * s, 610 * s, w - 70 * s, 600 * s, { n: 9, t0: golpe, comba: 70 * s, amp: 0.12 });
// la caja: entra creciendo desde el piso (back.out(1.6)) y se aplasta cuando llega el documento
var e = L.entra(0.0, 0.45), ap = L.aplaste(golpe, { k: 0.24, d: 0.9 }), cw = 470 * s, ch = 330 * s;
L.sombra(cx, piso, cw * 0.62, e);
L.escalar(cx, piso, e * ap.sx, e * ap.sy, function () {
  L.recorte(PK.rrect(cx - cw / 2, piso - ch, cw, ch, 22 * s), "#c98b52", { linea: true });
  L.recorte(PK.rrect(cx - cw * 0.36, piso - ch * 0.62, cw * 0.72, ch * 0.3, 14 * s), L.PAL.crema, { borde: 0, sombra: false });
  PK.texto("CAJA", cx, piso - ch * 0.4, 62 * s, L.PAL.tinta, { fuente: "display", align: "center" });
  // solapas que se abren y rebotan (follow-through)
  var ab = PK.clamp((t - 0.9) / 0.35) - 0.25 * L.vaiven(golpe, 1, 2.2, 3.5);
  [-1, 1].forEach(function (k) {
    var a = k * (0.15 + 1.05 * ab), bx = cx + k * cw / 2;
    L.recorte(PK.xform([[0, 0], [-k * cw * 0.48, 0], [-k * cw * 0.46, -60 * s], [0, -60 * s]], bx, piso - ch, a), "#b9773f", { linea: true, borde: 4 * s });
  });
});
// estrellitas de ANTICIPACIÓN sobre la boca de la caja; el documento cae estirado y entra con smear
L.estrellitas(cx, piso - ch - 60 * s, 120 * s, 0.85, { n: 5, d: 0.45 });
function hoja(x, y, k, giro) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(giro); ctx.scale(k, k);
  L.recorte(PK.rrect(-130 * s, -340 * s, 260 * s, 340 * s, 10 * s), L.PAL.crema, { linea: true });
  for (var i = 0; i < 5; i++) L.recorte(PK.rrect(-100 * s, -300 * s + i * 52 * s, (i === 0 ? 130 : 200) * s, 18 * s, 9 * s), i === 0 ? L.PAL.coral : "#d9cbb0", { borde: 0, sombra: false });
  ctx.restore();
}
if (t >= 0.35 && t < golpe + 0.04) {
  var u = PK.clamp((t - 0.35) / (golpe - 0.35)), y = PK.lerp(-60 * s, piso - ch - 30 * s, u * u), est = 1 + 0.35 * u;
  L.escalar(cx, y, 1 / Math.sqrt(est), est, function () { hoja(cx + Math.sin(t * 7) * 40 * s * (1 - u), y, 1, Math.sin(t * 6) * 0.25 * (1 - u)); });
}
// la caja «lee»: las páginas salen en dominó y vuelan en arco hasta el contador
for (var j = 0; j < 6; j++) {
  var tj = golpe + 0.15 + PK.escalonar(j, 6, { cada: 0.22 }), ej = (t - tj) / 0.6;
  if (ej <= 0 || ej >= 1) continue;
  var ex = PK.EZ.io(ej), px = PK.lerp(cx, w - 200 * s, ex), py = PK.lerp(piso - ch, 760 * s, ex) - Math.sin(ej * Math.PI) * 260 * s;
  hoja(px, py + 60 * s, 0.32 + 0.1 * Math.sin(ej * Math.PI), ej * 5 + j);
}
L.smear(cx, piso - ch - 30 * s, 210 * s, golpe);
L.estrellitas(cx + 160 * s, piso - ch - 40 * s, 140 * s, golpe + 0.1, { n: 6, d: 0.6, key: "exito" });
// dos monitos de cartulina, testigos: Nico mira y celebra tras el golpe; Bit (lentes) señala la caja
var pl = L.plano([0], { fin: 3.4, hold: 0.45 });
L.monito("nico").en(cx - 350 * s, piso).tam(270 * s).mira(1).accion(t < golpe ? "quieto" : "celebrar", t < golpe ? t : pl.pose - golpe).expresion(t < golpe ? "neutral" : "muy-feliz").dibujar();
L.monito("bit", { accesorio: "lentes" }).en(cx + 360 * s, piso).tam(260 * s).mira(-1).accion("apuntar", Math.min(t, 2.6), { a: [cx, piso - ch * 0.6] }).expresion(t < golpe ? "pensativo" : "feliz").dibujar();
L.contador("Páginas", 0, 12, { t0: golpe + 0.6, d: 1.4, x: w - 330 * s, y: 690 * s });
L.capitulo(1, 3, "Tu documento\nentra", { t0: 0.05 });
L.acabado();
