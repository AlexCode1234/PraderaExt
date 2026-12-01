---
name: Collage en stop-motion (kit PK)
description: El estilo collage — recortes ESTÁTICOS de fotos y papel superpuestos que se mueven en stop-motion a 12 fps: foto con borde de sticker o marco, papel rasgado, cinta y grapa, trama halftone, letras recortadas tipo nota de rescate, flechas de papel, capas con paralaje; fotos reales de la noticia recortadas
triggers: collage, stop-motion, stop motion, recortes, recorte de foto, foto recortada, letras recortadas, nota de rescate, papel rasgado, sticker, halftone, trama, cinta adhesiva, técnica collage
---
## El medio
Las piezas NO se deforman: cada recorte es una foto o un papel fijo que cambia solo de lugar, giro y escala. El tiempo va en dos: `PK.collage.tq()` = t cuantizado a 12 fps (o `fps: 8`), y cada pieza tiembla 1–3 px por cuadro con `PK.collage.jitter(clave)` (determinista). Por eso nunca quedan quietas y pasan «movimiento-real».

## Escena completa (lo normal: 3 a 7 recortes)
```js
PK.cuadro(ctx, t, w, h, paleta);
var C = PK.collage, P = C.PAL, s = w / 1080;
var r = C.escena({
  fps: 12, semilla: 7, dur: 5, fondo: P.crema, fondoO: { trama: { paso: 16, al: 0.08 } },
  camara: { de: [-40 * s, 0, 1], a: [60 * s, -30 * s, 1.08] },          // paneo + zoom; las capas de atrás se mueven menos (paralaje)
  tiras: [{ y: 560 * s, alto: 200 * s, color: P.rosa, capa: 0.2 }],      // banda de papel rasgado con fibra blanca
  recortes: [
    { src: "~/Pradera/video-diario/2026-11-20-escena-1.png", key: "foto", x: 420 * s, y: 900 * s, w: 640 * s, h: 520 * s, rot: -0.07, forma: "foto", polaroid: true, capa: 0.5, cinta: true, flota: 12, entrada: { tipo: "desliza", desde: "izq", t0: 0 } },
    { src: P.cielo, key: "nube", x: 780 * s, y: 1250 * s, w: 420 * s, h: 300 * s, forma: "rasgado", trama: true, capa: 0.7, flota: 16, entrada: { tipo: "cae", t0: 0.7 } },
    { src: P.mostaza, key: "sol", x: 860 * s, y: 760 * s, w: 200 * s, h: 200 * s, forma: "circulo", borde: 8, capa: 0.9, flota: 22, entrada: { tipo: "pop", t0: 1.4 } },
  ],
  flechas: [{ de: "sol", a: "foto", t0: 2, d: 0.5, color: P.rojo, curva: 40 }],   // crece de una pieza a otra
  letras: [{ texto: "ÚLTIMA HORA", y: 400 * s, size: 118 * s, t0: 1.6, paso: 0.06, entrada: "cae" }],
});
```
`src` = ruta LITERAL de una foto (el motor la lee de la carpeta personal y se la pasa a la caja) o un color. `r.<key>` = dónde quedó cada recorte ({x, y, w, h, rot}) para pegarle una etiqueta (`PK.papel.etiqueta`) o apuntarle.

## Un recorte suelto
`C.recorte(src, { x, y, w, h, rot, escala, forma, borde, sombra, trama, capa, entrada, salida, flota, cinta, key })`
- forma: `"auto"` (PNG con transparencia → su silueta; foto sin alfa → `"tijera"`), `"alfa"`, `"tijera"` (8–12 cortes rectos), `"rasgado"` (borde rasgado con fibra), `"foto"` (marco blanco; `polaroid: true`), `"rect"`, `"circulo"` o una lista de puntos.
- borde: px de sticker blanco (fotos: 10 por defecto). sombra: `"suave"` | `"dura"` | `false`. trama: `true` (halftone por luminancia en fotos) o `{ paso, color, al }`.
- entrada: `"cae"` (cae y rebota), `"desliza"` (`desde: izq|der|arriba|abajo`, con sobrepaso), `"sube"`, `"pop"`, `"cinta"` (baja, se aplasta y se pega). `{ tipo, t0, d }`. salida: `{ tipo: "pop"|"desliza"|"cae", t0 }`.
- cinta: `true` | `"dos"` | `"grapa"`. Anima el tamaño con `escala`, no con `w`/`h` (la pieza se hornea una vez por tamaño).

## Piezas sueltas
`C.letras(texto, x, y, tamaño, { t0, paso, entrada })` (cada letra un papel, fuente y giro distintos) · `C.flecha(x1, y1, x2, y2, { frac, color, curva })` · `C.cinta(x, y, largo, ángulo)` · `C.grapa(x, y, ángulo)` · `C.tira(y, alto, color)` · `C.fondo(color, { trama })` · `C.camara(dx, dy, zoom)` + `capa` en cada pieza.

## Fotos reales de la noticia
Tarjeta «Imagen local» con «Recorte para collage: Sí»: pide el sujeto aislado sobre verde plano y deja `<nombre>-recorte.png` con transparencia: úsalo con `forma: "alfa"` y su borde de sticker sale de la silueta. Sin recorte, cualquier foto va con `"tijera"`, `"foto"` o `"rasgado"`.

## Checklist del estilo
1. Fondo de cartulina con grano (y trama tenue). 2. Tres a siete recortes a distintas `capa`, con borde blanco o rasgado y sombra. 3. Entradas escalonadas (no todo a la vez) y vaivén (`flota`) después. 4. Titular con letras recortadas o etiquetas, nunca texto pelado. 5. La cámara se mueve (paneo/zoom) para que se note el paralaje. Paleta corta: crema, rosa polvo, cielo, ciruela (`C.PAL`). Ejemplos: `examples/kit-animacion/collage-fotos-noticia.js`, `collage-concepto.js`.
