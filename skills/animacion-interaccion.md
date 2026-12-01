---
name: Movimiento de objetos e interacción (kit PK 2D)
description: API de tiempo, resortes y cámara 2D del kit PK con un ejemplo que corre en la caja (anticipación, viaje, estela y reacción), cómo un monito toma, lleva, empuja o lanza un objeto, física en forma cerrada (caída con rebotes, tiro, aplastar), el contacto en cuadros con detención y peso, y partículas con propósito
triggers: kit pk, camara 2d, resorte, tomar objeto, llevar objeto, empujar, lanzar, rebote, caida, fisica, contacto, props, confeti, interaccion, particulas, peso
---
## Tiempo, masa y cámara 2D
Cuerpo de `dibujar(ctx, t, w, h, paleta, azar)`, sin estado ni `Math.random` ni `Date` (`PK.RNG("clave")`, `azar()`). Primera línea `PK.cuadro(ctx, t, w, h, paleta);`, luego `var s = w / 1080;`. Topes: 50 ms por cuadro, ~300 elementos, 8.000 caracteres. El ejemplo pasa la caja: ciclo de 1,2 s sin huecos y cada vuelta deja huella.
- `PK.ev(t0, d)` 0→1 · `PK.ez("expo.out")(u)` · `PK.linea({ ez: "power3.out" }).a("caja").a("flecha", {}, "<0.1")`, luego `tl.p("flecha", tt)` y `tl.fin("caja")` · `PK.escalonar(i, n, { cada: 0.08 })`.
- Masa: `PK.mover(t0, de, a, PK.RESORTE.suave)`; varios destinos: `PK.pista([[0, x0], [1.5, x1]], PK.RESORTE.jugueton)`. Presets `firme`, `suave`, `pesado`, `jugueton`.
- Cámara: `PK.camara(cx, cy, zoom, giro)` pone ese punto del mundo al centro; `PK.pantalla()` para lo de encima; `PK.empuje(t0, t1, [x, y], 1.15)`; `PK.temblor(tGolpe, 14)`. Paralaje: `PK.multiplano({ x: dx, zoom: 1 }, [{ profundidad: 0.2, dibuja: fondo }, { profundidad: 1, dibuja: sujeto }])`.
```js
PK.cuadro(ctx, t, w, h, paleta);
var s = w / 1080, P = 1.2, k = Math.floor(t / P), u = t - k * P, col = k % 2 ? paleta.acento2 : paleta.acento;
var tl = PK.linea({ ez: "power2.inOut" }).a("anti", { d: 0.15, ez: "power2.out" }, 0).a("viaje", { d: 0.5 });
var X = function (q) { return (PK.lerp(200, 830, tl.p("viaje", q)) - 60 * tl.p("anti", q) * (1 - tl.p("viaje", q))) * s; };
var Y = function (q) { var v = tl.p("viaje", q); return (1000 - 1000 * v * (1 - v)) * s; };             // arco, no recta
var carta = function (q, a) { ctx.globalAlpha = a; ctx.fillStyle = col; ctx.fillRect(X(q) - 100 * s, Y(q) - 130 * s, 200 * s, 260 * s); };
if (u < 0.7) { carta(u - 2 / 60, 0.12); carta(u - 1 / 60, 0.25); carta(u, 1); ctx.globalAlpha = 1; }   // estela + sujeto
var e = u - tl.fin("viaje"), g = e > 0 ? Math.exp(-7 * e) * Math.sin(20 * e) : 0;           // reacciona al llegar y se asienta
PK.aplastar(830 * s, 1300 * s, g * 0.8, function () {
  ctx.fillStyle = paleta.texto; ctx.fillRect(680 * s, 1050 * s, 300 * s, 250 * s);
  for (var i = 0; i < Math.min(k + (e > 0 ? 1 : 0), 8); i++) { ctx.fillStyle = i % 2 ? paleta.acento2 : paleta.acento; ctx.fillRect(700 * s, (1020 - i * 34) * s, 260 * s, 26 * s); } // la pila crece
});
```
Estela en una línea para lo que cruza rápido: `PK.desenfoque(ctx, t, function (tt) { dibujarPelota(tt); }, { n: 4, obturador: 1 / 20 })` (dibuja `n` instantes del obturador; solo el último va opaco).

## Tomar, llevar, empujar
**El objeto obedece a la mano o a la física, nunca a las dos**: antes del agarre va en su lugar; desde el agarre, en `r.manoFrente`.
```js
var r = nico.accion("tomar", t - 1.8, { objeto: [xCaja, ySuelo - 60 * s], tAgarre: 0.45 }).dibujar();
var p = r.agarrado ? [r.manoFrente[0] + 10 * s, r.manoFrente[1] + 55 * s] : [xCaja, ySuelo];
PK.prop.regalo(p[0], p[1], 125 * s, paleta.acento, paleta.acento2);
```
Empujar: `accion("empujar", t, { a: [xBorde, yAltura] })`; el objeto avanza con el cuerpo.

## Física en forma cerrada
- Caída: `var c = PK.fisica.caida(t, t0, yInicio, ySuelo, { rebote: 0.5 });` → `c.y`, `c.golpes`. Rebote: metal o caja llena 0,15-0,3; pelota 0,5-0,7.
- Choque: `PK.aplastar(x, ySuelo, PK.fisica.impacto(t, c.golpes, 0.12) * 0.6, function () { PK.prop.pelota(x, c.y, r, color); });`
- Tiro: `PK.fisica.tiro(t, t0, p0, [vx, vy], g)` (px/s; g ≈ 2600 × s). Atrapar = el tiro llega a la mano del otro en t1: despeja la velocidad de p0, p1 y t1 - t0.

## El contacto, en cuadros
Anticipación 4-6 → contacto: el objeto se aplasta y **todo se detiene 2-4 cuadros** (`var tt = t < tg ? t : t < tg + 0.1 ? tg : t - 0.1;` y dibujas con `tt`), con `PK.estallido` y `PK.temblor(tg, 14)` → continúa con su física → el otro reacciona 3-6 cuadros después. Lo pesado: más anticipación, menos rebote, más temblor.
Partículas: solo desde el punto de contacto en el golpe, 8-20 trozos de `PK.RNG("chispas")` con `tiro`, giro `(t - t0) * R.r(4, 12)`, viven 0,4-0,8 s. Props: `PK.prop.pelota/caja/regalo/globo/cartel`; mundo: `PK.mundo.cielo/nubes/colinas/suelo/arbol/casa`.
