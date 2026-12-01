// Estilo «limpio», capítulo 3/3 (3,4 s): «sale la RESPUESTA». La caja tiembla y se agacha (anticipación + estrellitas), salta como caja sorpresa: el resorte
// estira, la tarjeta de respuesta aplasta al llegar arriba (smear en el golpe), cae confeti que gira, los banderines siguen el golpe y los monitos saltan.
var L = PK.estilo("limpio"); PK.cuadro(ctx, t, w, h, paleta);
var F = L.escenario("mostaza"), s = w / 1080, cx = w * 0.5, piso = F.suelo, salto = 1.1;
L.banderines(60 * s, 640 * s, w - 60 * s, 650 * s, { n: 9, t0: salto, comba: 60 * s, colores: [L.PAL.coral, L.PAL.petroleo, L.PAL.crema, L.PAL.rosa] });
// la caja: anticipa (se agacha y tiembla) antes de soltar el resorte
var cw = 430 * s, ch = 300 * s, ag = t < salto ? PK.smooth(0.35, salto, t) : 0, tiembla = t > 0.5 && t < salto ? Math.sin(t * 70) * 5 * s : 0, ap = L.aplaste(salto + 0.02, { k: 0.18 });
L.sombra(cx, piso, cw * 0.6);
L.escalar(cx, piso, (1 + 0.08 * ag) * ap.sx, (1 - 0.12 * ag) * ap.sy, function () {
  L.recorte(PK.rrect(cx - cw / 2 + tiembla, piso - ch, cw, ch, 20 * s), L.PAL.rojo, { linea: true });
  for (var i = 0; i < 3; i++) L.recorte(PK.xform([[0, -34 * s], [30 * s, 0], [0, 34 * s], [-30 * s, 0]], cx - 120 * s + i * 120 * s + tiembla, piso - ch / 2), L.PAL.dorado, { borde: 3 * s, sombra: false });
});
L.estrellitas(cx, piso - ch - 40 * s, 130 * s, 0.55, { n: 5, d: 0.4 });
// resorte + tarjeta de respuesta (elastic.out: estira, pasa de largo y vuelve) con aplaste al llegar
if (t >= salto) {
  var r = PK.ez("elastic.out(1, 0.45)")(PK.clamp((t - salto) / 0.9)), alto = PK.lerp(0, 190 * s, r), base = piso - ch, tope = base - alto;
  ctx.save(); ctx.strokeStyle = L.PAL.tinta; ctx.lineWidth = 9 * s; ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(cx, base);
  for (var z = 1; z <= 8; z++) ctx.lineTo(cx + (z % 2 ? -36 : 36) * s * (z < 8 ? 1 : 0), base - alto * z / 8);
  ctx.stroke(); ctx.restore();
  var ap2 = L.aplaste(salto + 0.28, { k: 0.25 }), tw = 500 * s, th = 220 * s, mece = L.vaiven(salto + 0.3, 0.06, 1.4, 2.5);
  ctx.save(); ctx.translate(cx, tope); ctx.rotate(mece); ctx.scale(ap2.sx, ap2.sy);
  L.tarjeta(-tw / 2, -th, tw, th, { cinta: "esquinas" });
  L.recorte(PK.rrect(-tw / 2 + 30 * s, -th + 34 * s, tw - 60 * s, 64 * s, 12 * s), L.PAL.coral, { borde: 0, sombra: false });
  PK.texto("RESPUESTA", 0, -th + 82 * s, 48 * s, L.PAL.crema, { fuente: "display", align: "center" });
  for (var q = 0; q < 2; q++) L.recorte(PK.rrect(-tw / 2 + 50 * s, -th + 124 * s + q * 40 * s, (q ? 260 : 400) * s, 20 * s, 10 * s), "#d9cbb0", { borde: 0, sombra: false });
  PK.destello(tw / 2 - 30 * s, -th + 20 * s, 26 * s * PK.clamp((t - salto - 0.3) / 0.2), L.PAL.estrella);
  ctx.restore();
}
L.smear(cx, piso - ch - 120 * s, 230 * s, salto);
// confeti de papel: cae girando, cada pieza con su retardo (escalonado) y su vaivén
if (t > salto) for (var c = 0; c < 26; c++) {
  var R = PK.RNG("confeti", c), t0 = salto + PK.escalonar(c, 26, { cada: 0.025 }), e = t - t0;
  if (e < 0) continue;
  var x = R.r(80, 1000) * s + Math.sin(e * 4 + c) * 40 * s, y = 380 * s + e * R.r(330, 480) * s, a = e * R.r(4, 9) + c;
  if (y > piso - 10 * s) continue;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(1, Math.cos(e * 7 + c));
  ctx.fillStyle = [L.PAL.coral, L.PAL.petroleo, L.PAL.crema, L.PAL.rosa, L.PAL.dorado][c % 5]; ctx.fillRect(-12 * s, -7 * s, 24 * s, 14 * s); ctx.restore();
}
var pl = L.plano([0], { fin: 3.4, hold: 0.45 });
L.monito("nico").en(cx - 380 * s, piso).tam(260 * s).mira(1).accion(t < salto + 0.2 ? "quieto" : "saltar", t < salto + 0.2 ? t : pl.pose - salto - 0.2, { alto: 22 }).expresion(t < salto ? "sorpresa" : "muy-feliz").dibujar();
L.monito("bit", { accesorio: "lentes" }).en(cx + 380 * s, piso).tam(260 * s).mira(-1).accion(t < salto + 0.3 ? "quieto" : "celebrar", t < salto + 0.3 ? t : pl.pose - salto - 0.3).expresion(t < salto ? "sorpresa" : "muy-feliz").dibujar();
L.contador("Claridad", 0, 100, { t0: salto + 0.2, d: 1.2, formato: "%", x: 60 * s, y: 760 * s, ancho: 240 * s, rot: -0.03 });
L.capitulo(3, 3, "Sale la\nrespuesta", { t0: 0.05 });
L.acabado();
