---
name: Estilo limpio (diorama de cartulina, kit PK)
description: El estilo visual global «limpio» — diorama 2.5D de cartulina en 3 franjas fijas (escena, piso de madera, subtítulos en tarjetas sobre madera oscura), un objeto-metáfora por escena, cartel de capítulo, contador que sube, monitos de cartulina y movimiento con sobrepaso y poses quietas antes del corte
triggers: estilo limpio, estilo-limpio, limpio, diorama, cartulina, cartel de capitulo, contador, subtitulos en tarjetas, tarjetas, monito cartulina, explicar una idea
---
## Cuándo
Para EXPLICAR una idea paso a paso (cómo funciona algo, un proceso de 3-6 pasos). El Director de arte lo elige con `"estilo": "limpio"` en el guion: el video entero va en este estilo y los subtítulos salen solos en tarjetas (`tarjetas`). En producción: `"visual": "limpio"` en la sección de arte (técnica del animador: estilo-limpio).

## Layout fijo (el ojo nunca busca)
`var L = PK.estilo("limpio"); var F = L.escenario(L.ORDEN[n - 1]);` pinta la escena (0–62,5 %: rayas de 2 tonos del color del capítulo, luz de arriba, viñeta leve), el piso de madera (`F.suelo` = donde todo se apoya) y el zócalo de madera oscura donde va el subtítulo: NADA tuyo ahí. Un color por capítulo (`L.ORDEN`: rosa, petroleo, lavanda, mostaza…): el color ES el marcador. Arriba `L.capitulo(n, total, "título", { t0 })`; un contador `L.contador("etiqueta", de, a, { t0, d, formato: "%"|"x"|"n/m" })` mide el progreso. Cierra con `L.acabado()` (grano de papel).

## Piezas
- Objeto-metáfora GRANDE y centrado sobre `F.suelo`: `L.recorte(puntos, color, { linea: true })` (troquel crema, gradiente con luz arriba-izquierda, sombra suave) + `L.sombra(x, F.suelo, rx)`. Tarjetas y carteles: `L.tarjeta`, `L.cartel`, `L.cinta`.
- Monitos de cartulina (diseños propios, una pieza cuerpo-cabeza, 4 patitas, ojos ^ ^, sin boca; la expresión va en ojos y accesorio): `L.monito("nico", { accesorio: "lentes" }).en(x, F.suelo).tam(260).accion("celebrar", t - t0).expresion("muy-feliz").dibujar()`. Son testigos chicos (10-12 % del ancho); el objeto manda.
- Llena el tercio de arriba (cartel, banderines `L.banderines`, contador): la regla de composición mide los tercios.

## Movimiento (curvas con nombre de PK, GSAP/Lenis reimplementadas)
- Entradas `L.entra(t0, d)` = back.out(1,6): todo aterriza con sobrepaso. Piezas en dominó: `t0 + PK.escalonar(i, n, { cada: 0.07 })`. Secuencias: `PK.linea({ ez: "back.out(1.6)" }).a("caja").a("lupa", {}, "<0.07")` y `tl.p("lupa")`.
- Anticipación: `L.estrellitas(x, y, r, tGolpe - 0.4)` antes de la acción. Golpe: `L.smear(x, y, tam, tGolpe)` (estrella blanca de 2 cuadros) y `L.aplaste(tGolpe)` → {sx, sy} con `L.escalar(x, base, sx, sy, fn)`. Caídas `L.caer`; follow-through `L.vaiven` y banderines con `{ t0: tGolpe }`.
- Contadores con expo-out (Lenis). Pose final quieta 0,3-0,5 s antes del corte: `var pl = L.plano([0], { fin: dur })` y usa `pl.pose` como tiempo de la acción. Corte seco cada ~3 s (una escena = una idea).

## Ejemplo (corre en la caja)
```js
var L = PK.estilo("limpio"); PK.cuadro(ctx, t, w, h, paleta);
var F = L.escenario("lavanda"), s = w / 1080, cx = w / 2, golpe = 1.2;
L.banderines(60 * s, 640 * s, w - 60 * s, 650 * s, { t0: golpe });
var e = L.entra(0.1, 0.45), ap = L.aplaste(golpe);
L.sombra(cx, F.suelo, 240 * s, e);
L.escalar(cx, F.suelo, e * ap.sx, e * ap.sy, function () { L.recorte(PK.rrect(cx - 200 * s, F.suelo - 320 * s, 400 * s, 320 * s, 24 * s), L.PAL.petroleo, { linea: true }); });
L.estrellitas(cx, F.suelo - 360 * s, 120 * s, golpe - 0.4);
L.smear(cx, F.suelo - 340 * s, 200 * s, golpe);
var pl = L.plano([0], { fin: 3, hold: 0.4 });
L.monito("mishi").en(cx - 360 * s, F.suelo).tam(250 * s).mira(1).accion(t < golpe ? "quieto" : "celebrar", Math.max(0, pl.pose - golpe)).dibujar();
L.monito("osa", { accesorio: "sombrero" }).en(cx + 360 * s + 40 * s * Math.sin(t * 3), F.suelo).tam(240 * s).mira(-1).accion("saltar", t % 1.5).dibujar();
L.contador("Ideas", 0, 3, { t0: golpe, d: 1, formato: "n/m", total: 3 });
L.capitulo(1, 3, "Una idea\npor escena", { t0: 0 });
L.acabado();
```
Muestra completa (3 escenas, ~10 s): `examples/kit-animacion/limpio-1-entra.js`, `limpio-2-busca.js`, `limpio-3-sale.js`.
