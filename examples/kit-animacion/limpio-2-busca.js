// Estilo «limpio», capítulo 2/3 (3,4 s): «la lupa BUSCA». Las fichas del documento caen en dominó (70 ms entre piezas) sobre un tablero; la lupa barre en
// arco con anticipación, las fichas se encienden a su paso y la que sirve salta (aplaste + estrellitas + smear). El contador de coincidencias sube.
var L = PK.estilo("limpio"); PK.cuadro(ctx, t, w, h, paleta);
var F = L.escenario("petroleo"), s = w / 1080, cx = w * 0.5, piso = F.suelo, hallazgo = 2.15;
// tablero de corcho con patas: entra desde el piso
var e = L.entra(0.05, 0.4), bw = 640 * s, bh = 470 * s, by = piso - 70 * s - bh;
L.sombra(cx, piso, bw * 0.55, e);
L.escalar(cx, piso, e, e, function () {
  [-1, 1].forEach(function (k) { L.recorte(PK.rrect(cx + k * bw * 0.36 - 14 * s, by + bh - 20 * s, 28 * s, 90 * s, 6 * s), "#8a5a33", { borde: 0, sombra: false }); });
  L.recorte(PK.rrect(cx - bw / 2, by, bw, bh, 18 * s), "#c9955f", { linea: true });
});
// 3 x 3 fichas en dominó; la lupa las recorre en orden y la 5.ª es la que sirve
var lupa = PK.linea({ ez: "power2.inOut" }).a("ida", { d: 0.75 }, 1.15).a("vuelta", { d: 0.35, ez: "back.out(1.6)" }, ">");
var cam = [[0.2, 0.25], [0.5, 0.25], [0.8, 0.25], [0.8, 0.75], [0.5, 0.75], [0.2, 0.75]], u = lupa.p("ida"), k = Math.min(5, Math.floor(u * 5.999)), f = u * 5 - Math.floor(u * 5);
var pa = cam[Math.min(4, k)], pb = cam[Math.min(5, k + 1)], lx = PK.lerp(pa[0], pb[0], f), ly = PK.lerp(pa[1], pb[1], f);
if (t >= hallazgo - 0.35) { var r = PK.EZ.entrada(PK.clamp((t - hallazgo + 0.35) / 0.35)); lx = PK.lerp(lx, 0.5, r); ly = PK.lerp(ly, 0.5, r); }
if (t >= hallazgo + 0.15) { var r2 = PK.EZ.entrada(PK.clamp((t - hallazgo - 0.15) / 0.4)); lx = PK.lerp(0.5, 0.86, r2); ly = PK.lerp(0.5, 0.92, r2); }       // la lupa se aparta: se ve lo encontrado
var LX = cx - bw / 2 + 60 * s + lx * (bw - 120 * s), LY = by + 50 * s + ly * (bh - 100 * s);
for (var i = 0; i < 9; i++) {
  var c = i % 3, f2 = Math.floor(i / 3), x = cx - bw / 2 + 50 * s + c * 190 * s, y0 = by + 40 * s + f2 * 135 * s, t0 = 0.35 + PK.escalonar(i, 9, { cada: 0.07 });
  if (t < t0) continue;
  var y = L.caer(t0, y0 - 240 * s, y0, 0.45), cerca = Math.hypot(x + 85 * s - LX, y + 55 * s - LY) < 150 * s && t > 1.15, sirve = i === 4 && t >= hallazgo;
  var ap = sirve ? L.aplaste(hallazgo, { k: 0.3 }) : { sx: 1, sy: 1 };
  L.escalar(x + 85 * s, y + 110 * s, ap.sx, ap.sy, function () {
    L.tarjeta(x, y, 170 * s, 110 * s, { color: sirve ? L.PAL.coral : cerca ? "#fff6dd" : L.PAL.crema, rot: (PK.RNG("ficha", i).f() - 0.5) * 0.12, cinta: i % 2 === 0 });
    for (var q = 0; q < 3; q++) L.recorte(PK.rrect(x + 22 * s, y + 26 * s + q * 24 * s, (q === 2 ? 70 : 120) * s, 11 * s, 5 * s), sirve ? L.PAL.crema : "#d9cbb0", { borde: 0, sombra: false });
  });
}
// estrellitas de anticipación antes del hallazgo, smear en el golpe y éxito después
L.estrellitas(cx, by + bh / 2, 120 * s, hallazgo - 0.4, { n: 4, d: 0.35 });
L.smear(cx, by + bh / 2, 170 * s, hallazgo);
L.estrellitas(cx, by + bh / 2, 200 * s, hallazgo + 0.08, { n: 7, d: 0.6, key: "exito" });
// la lupa (aro dorado + mango de madera), con un leve giro de arrastre
if (t > 0.9) {
  var ent = L.entra(0.9, 0.35), giro = -0.5 + 0.12 * Math.sin(t * 5) * (1 - lupa.p("vuelta"));
  ctx.save(); ctx.translate(LX, LY + (1 - ent) * 400 * s); ctx.rotate(giro); ctx.scale(ent, ent);
  L.recorte(PK.rrect(-18 * s, 70 * s, 36 * s, 170 * s, 14 * s), "#8a5a33", { linea: true });
  L.recorte(PK.elipse(0, 0, 95 * s, 95 * s, 0, 40), L.PAL.dorado, { linea: true });
  ctx.globalAlpha = 0.55; L.recorte(PK.elipse(0, 0, 70 * s, 70 * s, 0, 40), "#cfe8ef", { borde: 0, sombra: false, luz: false }); ctx.globalAlpha = 1;
  L.recorte(PK.elipse(-26 * s, -28 * s, 16 * s, 26 * s, 0.6, 16), "#ffffff", { borde: 0, sombra: false, luz: false });
  ctx.restore();
}
var pl = L.plano([0], { fin: 3.4, hold: 0.45 });
L.monito("nico").en(cx - 390 * s, piso).tam(250 * s).mira(1).accion(t < hallazgo ? "quieto" : "sorpresa", t < hallazgo ? t : pl.pose - hallazgo).expresion(t < hallazgo ? "pensativo" : "sorpresa").dibujar();
L.monito("bit", { accesorio: "lentes" }).en(cx + 395 * s, piso).tam(250 * s).mira(-1).accion(t < hallazgo ? "pensar" : "celebrar", t < hallazgo ? t : pl.pose - hallazgo).expresion(t < hallazgo ? "pensativo" : "muy-feliz").dibujar();
L.contador("Coincidencias", 0, 3, { t0: 1.3, d: 1.1, x: w - 320 * s, y: 500 * s, ancho: 270 * s });
L.capitulo(2, 3, "La lupa\nbusca", { t0: 0.05 });
L.acabado();
