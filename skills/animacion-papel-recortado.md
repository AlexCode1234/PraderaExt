---
name: Papel recortado (kit PK)
description: El estilo de papel recortado hecho por código (portado de cth9191/animate) — recortes con borde rasgado que hierve, sombra, grano y lápiz de cera; patrones; la chispa como héroe; bustos, manos y objetos; etiquetas a mano; papel superpuesto sobre una foto
triggers: papel recortado, cut paper, collage, recorte, chispa, etiqueta, papel sobre imagen, foto con papel, grano de papel
---
## El medio
`PK.papel.recorte(puntos, color, o)` es todo: borde rasgado (`tear`), sombra suave (`sb`, `sy`), grano (`grain`), lápiz de cera (`crayon: "#color"`), patrón (`pat: PK.papel.pat.rayas(c, ancho, sep, ang)`, `puntos(c, r, sep)`, `cuadrille(c, w)`, `lineas`, `madera`). Formas: `PK.papel.rect(x, y, w, h, r)`, `PK.elipse(cx, cy, rx, ry, giro, n)`, `PK.capsula(x1, y1, x2, y2, grosor)`. Cada recorte lleva una `key` distinta y FIJA (si cambia cada cuadro, el borde tiembla de más).

## Piezas listas
`chispa(x, y, r, {animo, rayos})` (el héroe: flota y parpadea; su naranja es SOLO suyo), `persona(x, y, s, {animo, polera, poleraPat, lentes, barba})` (busto), `mano(x, y, s, ángulo, piel, manga)`, `reloj`, `gato` (vida de fondo), `taza` (con vapor), `planta`, `libros`, `etiqueta(texto, x, y, tamaño, {s, rot, frac})`, `fondo(color)` (pared a sangre). Ánimos: sonrie, feliz, wow, triste, concentrado. Los monitos también: `PK.personaje(id).papel()`.

## Checklist del estilo
1. Un personaje con cara que actúa. 2. Un mundo a sangre (pared, cielo, mesa): nunca un objeto flotando en blanco. 3. Se siente el papel: bordes, sombras y al menos un patrón por cuadro. 4. Tres o más detalles de vida de fondo (gato, vapor, pájaros). 5. Texto en etiquetas a mano, nunca letra pelada. No desvanezcas recortes con transparencia: aparecen con `PK.pop` o se van.

## Sobre una foto
```js
PK.cuadro(ctx, t, w, h, paleta);
var s = w / 1080;
PK.camara(w / 2 + 70 * s * Math.sin(t * 0.9), h / 2, 1.06 + 0.02 * t);   // la foto avanza (paneo + zoom), no solo «respira»
PK.dibujarImagen("~/Pradera/fotos/sala.png", -80 * s, -80 * s, w + 160 * s, h + 160 * s);   // ruta LITERAL: el motor la lee y se la pasa a la caja
PK.pantalla();
ctx.fillStyle = "rgba(251,246,234,0.18)"; ctx.fillRect(0, 0, w, h);    // velo para que el papel se lea
PK.papel.recorte(PK.papel.rect(-40, h - 330 * s + 14 * s * Math.sin(t * 5), w + 80, 400 * s, 0), PK.PAL.navy, { key: "tira", tear: 3 });
PK.papel.chispa(w * (0.62 + 0.18 * Math.sin(t * 1.3)), h * 0.4, 170 * s, { animo: "wow", rot: t * 1.6 });   // grande, viaja y gira
PK.grano({ al: 0.5 });
```
**Se mueve TODO el tiempo** (la caja exige que en 0,2 s cambie más del 1 % del cuadro en la mayoría de los instantes): recortes grandes que entran, giran o se mecen (`PK.rotar(puntos, cx, cy, 0.3 * Math.sin(t * 4))`), papeles que caen girando, el busto que rebota, la flecha que late y se vuelve a escribir. Un papel quieto encima de una foto quieta no pasa. La foto debe estar en la carpeta personal. Flecha que se escribe: `PK.tinta(puntos, { w: 14 * s, frac: PK.ev(1.1, 0.7), color: "#fbf6ea" })`. Ejemplo completo: `examples/kit-animacion/papel-sobre-imagen.js`.
