// Escena de 5 s (2d) en COLLAGE: tres fotos de la noticia recortadas (foto con marco y cinta, recorte a tijera, papel rasgado con grapa) entran en
// stop-motion a 12 fps sobre cartulina con trama; la cámara avanza con paralaje; un titular de letras recortadas entra letra por letra.
PK.cuadro(ctx, t, w, h, paleta);
var C = PK.collage, P = C.PAL, s = w / 1080;
var r = C.escena({
  fps: 12, semilla: 7, dur: 5, fondo: P.crema, fondoO: { trama: { paso: 16, al: 0.08 } },
  camara: { de: [-40 * s, 0, 1], a: [60 * s, -30 * s, 1.08] },
  tiras: [{ y: 560 * s, alto: 200 * s, color: P.rosa, capa: 0.2 }, { y: 1650 * s, alto: 260 * s, color: P.cielo, capa: 0.3, rot: -0.02 }],
  recortes: [
    { src: "~/Pradera/video-diario/2026-11-20-escena-1.png", key: "f1", x: 420 * s, y: 900 * s, w: 640 * s, h: 520 * s, rot: -0.07, forma: "foto", polaroid: true, capa: 0.5, cinta: true, flota: 12, entrada: { tipo: "desliza", desde: "izq", t0: 0, d: 0.6 } },
    { src: "~/Pradera/video-diario/2026-11-23-escena-1.png", key: "f2", x: 760 * s, y: 1240 * s, w: 520 * s, h: 460 * s, rot: 0.09, forma: "tijera", capa: 0.7, flota: 16, entrada: { tipo: "cae", t0: 0.7 } },
    { src: "~/Pradera/video-diario/2026-11-26-escena-3.png", key: "f3", x: 330 * s, y: 1420 * s, w: 480 * s, h: 360 * s, rot: -0.04, forma: "rasgado", trama: { paso: 7 }, capa: 0.85, cinta: "grapa", flota: 10, entrada: { tipo: "pop", t0: 1.4, d: 0.4 } },
    { src: P.mostaza, key: "p1", x: 860 * s, y: 760 * s, w: 200 * s, h: 200 * s, forma: "circulo", trama: { paso: 12, al: 0.3 }, capa: 0.9, flota: 22, entrada: { tipo: "pop", t0: 2.2 }, salida: { tipo: "pop", t0: 4.4 } },
  ],
  letras: [{ texto: "ÚLTIMA HORA", y: 400 * s, size: 118 * s, t0: 1.9, paso: 0.06, entrada: "cae", capa: 0.95 }],
});
// la etiqueta escrita a mano llega pegada a la foto grande y se mece
if (r.f1) PK.papel.etiqueta("¡mira!", r.f1.x + 170 * s, r.f1.y - 230 * s, 64 * s, { s: PK.pop(2.8, 0.3), rot: 0.12 + 0.05 * Math.sin(C.tq() * 5) });
