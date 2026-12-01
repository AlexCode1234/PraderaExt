// Escena de 5 s (2d) en COLLAGE que EXPLICA un concepto (la fotosíntesis) con recortes de papel y flechas de papel: el sol cae y rebota, la hoja se
// pega con cinta, el agua sube, las flechas crecen una tras otra hacia la hoja y sale el oxígeno; titular de letras recortadas; stop-motion a 12 fps.
PK.cuadro(ctx, t, w, h, paleta);
var C = PK.collage, P = C.PAL, s = w / 1080;
var hoja = [[0, -250], [70, -200], [150, -110], [190, 0], [160, 110], [90, 190], [0, 240], [-90, 190], [-160, 110], [-190, 0], [-150, -110], [-70, -200]].map(function (p) { return [p[0] * (1 - Math.abs(p[1]) / 600), p[1]]; }).map(function (p) { return [p[0] * s, p[1] * s]; });
var gota = [[0, -120], [70, 10], [60, 80], [0, 115], [-60, 80], [-70, 10]].map(function (p) { return [p[0] * s, p[1] * s]; });
var r = C.escena({
  fps: 12, semilla: 3, dur: 5, fondo: P.cieloP, fondoO: { trama: { paso: 18, al: 0.07, color: "rgba(40,60,90,1)" } },
  camara: { de: [0, 0, 1], a: [0, -40 * s, 1.06] },
  tiras: [{ y: 1720 * s, alto: 380 * s, color: P.verde, capa: 0.4 }],
  recortes: [
    { src: P.mostaza, key: "sol", x: 790 * s, y: 640 * s, w: 260 * s, h: 260 * s, forma: "circulo", trama: { paso: 11, al: 0.28 }, borde: 8, capa: 0.6, flota: 14, entrada: { tipo: "cae", t0: 0 } },
    { src: "#5e9b52", key: "hoja", x: 430 * s, y: 1130 * s, forma: hoja, borde: 10, capa: 0.7, cinta: true, flota: 10, rot: -0.12, entrada: { tipo: "cinta", t0: 0.5, d: 0.8 } },
    { src: P.cielo, key: "agua", x: 250 * s, y: 1600 * s, forma: gota, trama: { paso: 9, al: 0.25 }, borde: 8, capa: 0.8, flota: 18, entrada: { tipo: "sube", t0: 1.1 } },
    { src: P.blanco, key: "o2", x: 820 * s, y: 1420 * s, w: 230 * s, h: 230 * s, forma: "circulo", borde: 6, capa: 0.85, flota: 26, entrada: { tipo: "pop", t0: 3.3, d: 0.4 } },
  ],
  flechas: [
    { de: "sol", a: "hoja", t0: 1.6, d: 0.5, color: P.rojo, curva: 40 },
    { de: "agua", a: "hoja", t0: 2.3, d: 0.5, color: P.noche, curva: -30 },
    { de: "hoja", a: "o2", t0: 3.0, d: 0.5, color: P.ciruela, curva: 30 },
  ],
  letras: [{ texto: "LUZ + AGUA", y: 290 * s, size: 112 * s, t0: 0.2, paso: 0.07 }, { texto: "= AIRE", y: 480 * s, size: 112 * s, t0: 3.6, paso: 0.08, entrada: "cae" }],
});
// etiquetas de papel sobre cada pieza (aparecen cuando llega su flecha) y el «O₂» escrito en la burbuja
if (r.sol) PK.papel.etiqueta("sol", r.sol.x, r.sol.y + 175 * s, 58 * s, { s: PK.pop(1.2, 0.25), rot: -0.08 });
if (r.agua) PK.papel.etiqueta("agua", r.agua.x + 30 * s, r.agua.y - 150 * s, 58 * s, { s: PK.pop(2.4, 0.25), rot: 0.1 });
if (r.o2) PK.texto("O₂", r.o2.x, r.o2.y + 30 * s, 90 * s, P.noche, { align: "center", fuente: "display" });
