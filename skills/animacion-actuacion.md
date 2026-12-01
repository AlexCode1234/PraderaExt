---
name: Actuación de monitos 2D (rig pradera.rig2d/2)
description: Los siete monitos del kit PK (hoja de modelo, mocap), su API encadenable, acciones, mezclas y capas, expresiones y bocas, y el oficio de actuar con código — mirada que guía, reacción con retraso, poses legibles, tamaños de plano y cómo mantener el movimiento real mientras uno habla
triggers: monitos, personaje 2d, rig2d, caminar, correr, saltar, saludar, sentarse, apuntar, celebrar, hablar, boca, visemas, expresion, actuacion, puesta en escena, hoja de modelo
---
## La API (encadenable; un monito nuevo cada cuadro)
```js
var r = PK.personaje("monito-a", { paleta: PK.paletaDesde("monito-a", paleta, "acento") })
  .tam(700 * s).en(x, ySuelo).mira(1)           // alto en px; (x, y) = entre los pies; 1 derecha, -1 izquierda, o un punto [x, y]
  .vista("3/4")                                   // "frente" | "3/4" (por defecto) | "perfil"
  .accion("hablar", t - 0.5, { texto: "hola" })  // t LOCAL: segundos desde que empezó esa acción
  .expresion("feliz")                             // DESPUÉS de accion
  .dibujar();                                     // → {manoFrente, manoFondo, cabeza, pies, caja, agarrado}
```
Diseños (`PK.DISENOS`): `monito-a` Nico niño · `-b` Mishi gata · `-c` Bit robot · `-d` Osa · `-e` Ana adulta · `-f` Toby perro · `-g` Blop criatura. A medida: `{ proporciones: { cabeza: 1.2, piernas: 0.8 }, cuerpo: "pera" }` (`PK.CUERPOS`); papel: `{ estilo: "papel" }`.

## Acciones (`PK.ACCIONES`)
`quieto` · `caminar` / `correr` · `saltar {alto}` · `celebrar` · `saludar` · `sentarse {alto}` / `levantarse` · `apuntar {a}` · `hablar {texto}` · `sorpresa` · `empujar {a}` · `tomar {objeto, tAgarre}` (`r.agarrado`) · `pensar` · `triste`.
- Caminar: `.camina(t, { de, a, t0, t1, rapido })` planta los pies; NO muevas `x` a mano con `caminar` (patina). Entra caminando desde fuera de cuadro o ya en marcha.
- Transición: `.accion("sorpresa", 0.85).mezcla("celebrar", t - 3.8, PK.EZ.io((t - 3.8) / 0.3))`. Dos a la vez: `.camina(...).capa("saludar", t - 1)`.
- Manos: `.mano("frente", [x, y])` (IK) · `.manos("puno" | "palma" | "apunta" | "relajada", "ambas")`. Mirada: `.ojos("arriba" | "abajo" | "lado")`.
- Expresiones (`PK.EXPRESIONES`): neutral, feliz, muy-feliz, sorpresa, triste, enojo, pensativo, guino, miedo, esfuerzo.
- Boca: `.boca(0..1)` o visema (`PK.VISEMAS`); voz real: `PK.bocaAlineacion(alineacion, t)`; solo texto: `PK.bocaTexto(texto, t, 14)`.

## Lo que el rig ya hace (no lo dupliques)
Línea de acción, aplastar y estirar, anticipación, sobrepaso, arrastre de orejas, cola y ropa, arcos, contrapposto, parpadeo y respiración. Caminar, correr, saltar, saludar, sentarse y empujar vienen de mocap: no recortes su comienzo (el agache de `saltar` dura ~0,5 s).

## Actuar
- Mirada primero: los ojos (`.ojos([dx, dy])`, -1..1) van 2-4 cuadros antes que el giro del cuerpo (`.mira([x, y])` lo voltea hacia ese punto y los ojos lo siguen solos mientras la pose no fije `.ojos()`).
- Una idea por golpe (1,5-3 s). La reacción vende la acción: 3-6 cuadros DESPUÉS del estímulo. Pausa de 9-15 cuadros antes del remate; contraste de energía entre los dos.
- Pose clave legible en silueta: brazos separados del torso, perfil para empujar y cruzar, 3/4 para actuar, frente para hablarle a cámara.
- `quieto` y `hablar` solos NO pasan el juez de movimiento: mientras uno habla, el otro reacciona (`capa("apuntar")`, `mezcla("sorpresa")`) o un objeto del mundo cambia de estado.

## Puesta en escena
- Cuerpo entero: `tam` 650-900 px. Plano medio: `tam` 1300-1600 con las piernas cortadas abajo, dentro de la franja del subtítulo (ocúpala < 30 %); nunca cortado por los lados.
- Pies en la MISMA línea de suelo por fila; filas de atrás más chicas y más arriba. Entre centros ≥ 0,4 × altura.
- Todos en cuadro desde el primer segundo; cambia de plano (`PK.camara`) cada 2-3 s sobre la acción.
