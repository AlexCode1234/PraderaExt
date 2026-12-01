---
name: Animación de personajes
description: Golpes por cuadro y reglas de animación para personajes y objetos (anticipación, arco, solape, estirar y encoger, detención en el contacto, estela) con tiempos en cuadros, gestos y expresiones disponibles, puestos en escena, ópticas con función y arco por hora del día
triggers: animacion de personajes, anticipacion, hit stop, detencion en el contacto, lanzar y atrapar, golpear y esquivar, reglas de animacion, golpes por cuadro, puestos en escena
---
Las historias se escriben como acciones en orden (skill «Historias con personajes»); esto cubre cómo se **animan** y **dirigen**. Todo es función pura del tiempo.

## Golpes y reglas de animación (a 30 fps)
- **Anticipación** 4-8 cuadros: el brazo va atrás, el cuerpo se inclina y se aplasta.
- **Arco**: lo que vuela (`lanzar`) sube y baja, nunca en recta.
- **Solape**: brazo y cuerpo siguen 2-4 cuadros después de la acción, con un pequeño rebase.
- **Estirar y encoger** según la velocidad; el cuerpo se estira al empujar y se aplasta al apoyarse.
- **Detención en el contacto**: al pegar, la acción se congela N cuadros (5 por defecto en `lanzar` y `golpear`; `"detencion"` de 0 a 12; 2-4 para lo liviano, 6-8 para lo pesado): ahí está el peso.
- **Estela** del proyectil y, en el contacto, **chispa** y **onda**. La reacción del otro llega 3-6 cuadros después.
Gestos de acción (`gesto`): `lanzar` · `golpear` · `atrapar` · `esquivar` · `festejar`, más saludar, señalar, asentir, saltar, encogerse.
```json
{"quien":"robo","gesto":"lanzar","hacia":"nia","reaccion":"atrapar","camara":"plano-medio"}
{"quien":"robo","gesto":"golpear","hacia":"nia","reaccion":"esquivar","detencion":6}
{"quien":"nia","gesto":"festejar","dice":"¡La atrapé!","expresion":"feliz"}
```
`hacia` es el otro personaje; `reaccion` (atrapar o esquivar) la hace él, sincronizada con el contacto. En un personaje de imagen o 3D se mueve el cuerpo entero.

## Golpes por cuadro en cualquier escena
`"golpes":[{"de":0,"a":66,"que":"flota","en":"cuadros"},{"de":"66f","a":"96f","que":"impacto"}]`: segundos por defecto o cuadros (`"22f"`); lo declarado en el cuadro 22 ocurre EN el 22. Un `que` que empieza con `impacto`, `golpe`, `flash`, `pulso`, `sacudida` o `zoom` da un golpe de cámara que se asienta en ~8 cuadros. Escribe el plan como animador: concepto, golpes con inicio y fin, reglas y «evitar» (rectas, todo a la vez, cola que no llega tarde).

## Puestos en escena
`entra` y `mueve`: izq, centro-izq, centro, centro-der, der (o 0 a 1) y de **fondo** (`fondo-izq`, `fondo`, `fondo-der`: más chico y más arriba). Dos personajes del mismo plano nunca comparten puesto (el motor corre al segundo y lo avisa). Máximo 3 por plano en vertical.

## Cámara y ópticas
- `plano-general` ubica; `plano-medio` para acción; `primer-plano` para emoción y diálogo; `acercar`/`alejar` revelan; `seguimiento` al caminar; `paneo` recorre; `sacudida` solo en el impacto.
- El primer plano no corta: cabeza a pecho dentro de la zona segura; en una acción entre dos, los dos en cuadro.
- La cámara cambia con quien habla (en la mitad de las líneas o más). Primer plano 1-1,5 s; planos abiertos o en movimiento 2-3 s; tope 3,5 s; no más de dos ángulos seguidos del mismo recinto. Entre dos escenarios el corte es `whip-pan` salvo otra transición.

## Expresiones, escenarios y luz
Expresiones: neutral, feliz, sorprendido, triste, enojado, pensando, guiño. Escenarios: interior, calle, campo, espacio, escritorio, bosque, playa, aula, azotea, bosque-pixel, rio-pixel; mínimo 2 por historia. `luz` (amanecer, dia, atardecer, penumbra, noche, tenso, calido) marca el arco: abre en dia, conflicto en atardecer o penumbra, cierre en noche o vuelta al día. Una luz propia (`"luz":"#ffd27a"`) da contorno al personaje.
Contacto físico (`golpear`, `atrapar`) solo en el clímax. Cada protagonista lleva su `ancla` (2-3 rasgos fijos) y vestuario fijo. Cuadro lleno: sujeto grande, nada cortado contra el borde, corte de plano cada 2-3 s.
