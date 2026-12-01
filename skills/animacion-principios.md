---
name: Animación con oficio — medición, tiempos y principios
description: Base de todo animador (kit PK 2D y 3D, collage, Remotion) — qué mide el juez de movimiento y cómo pasarlo con movimiento con intención, tiempos en cuadros a 30 fps, curvas por intención, jerarquía, arrastre, asentamiento y estela, cámara con motivo y paralaje, objeto hilo y errores típicos del código generado
triggers: animar escena, codigo de la escena, easing, curvas, timing, principios de animacion, checklist del cuadro, movimiento real, paralaje, estela, anticipacion, asentamiento
---
## 1. Lo que mide el juez (toda técnica)
Compara cuadros separados 0,2 s, cada 0,4 s, en gris a 64 px de ancho, sin el subtítulo (26 % de abajo) ni ~12 % de cada borde, y **descuenta el movimiento global** (paneo de ±5 %, zoom 0,96-1,04). Un par es activo si ≥ 2 % del área cambia más de 30/255 de luminancia; la escena pasa con ≥ 50 % de pares activos.
- NO cuenta: cámara, fondo o grupo que se mueve en bloque; respirar 1-3 %, parpadeos, brillos que laten, partículas finas, adornos que flotan en el margen, cambios entre tonos parecidos.
- SÍ cuenta el sujeto que **cambia de estado**: viaja, se arma, se llena, se transforma, empuja a otro. Mínimo: una pieza de ~300 px que avanza ≥ 60 px cada 0,2 s, o ~170 × 170 px que cambian de forma o de tono con contraste fuerte.
- Sin huecos: la acción siguiente empieza ≤ 0,4 s después de la anterior; algo cambia de plano o de estado cada 2-3 s; en el gancho algo GRANDE se mueve desde el cuadro 1.
- Un ciclo idéntico que se repite se lee como quieto: cada vuelta deja huella (pila, contador, color).
Planifica un verbo por plano («la tarjeta viaja al servidor») que dure el plano entero.

## 2. Tiempos en cuadros a 30 fps
Anticipación 4-8 · acción o golpe 2-6 (la fase más rápida) · entrada de pieza chica 8-12, grande 14-20 · sobrepaso y asentamiento 8-16 · salida 65-75 % de su entrada · escalonado 2-4 entre piezas · pausa antes del remate 9-15 · rótulo de 3-5 palabras quieto 30-45 · cambio de plano 60-90. Más distancia, más tiempo (cruzar la pantalla ≈ ×1,8). Lo pesado tarda en arrancar y frenar; lo liviano rebota.

## 3. Curvas por intención
Entra = desacelera (`expo.out`, `power3.out`). Sale = acelera (`power2.in`). Viaja de A a B en cuadro = `power2.inOut`. Máquina, cinta, progreso = lineal. Con masa = resorte. Juguetón = `back.out(1.6)` (sobrepasa 5-10 %). Lineal en algo orgánico se ve robótico.

## 4. Jerarquía, arrastre y asentamiento
- **Una cosa manda**: el sujeto se mueve primero y más; lo secundario reacciona 3-6 cuadros después con ≤ 1/3 de su amplitud.
- **Anticipación**: 4-8 cuadros hacia el lado contrario (10-20 % de la distancia) antes de saltar, lanzar o empujar.
- **Arrastre**: lo que cuelga (cable, cola, etiqueta) es la MISMA curva con retraso, `pos(t - 0.07)`; cada eslabón 2-3 cuadros más tarde y más amplio hacia la punta.
- **Asentamiento**: al llegar pasa 5-10 % y vuelve en 8-12 cuadros (resorte); nada frena en seco salvo un golpe.
- **Arcos**: lo que viaja sigue una curva. **Aplastar** con volumen constante (`sy = 1 / sx`, máx. 20 %), solo lo blando.
- **Estela**: lo que cruza a > 600 px/s se dibuja también en `t - 1/60` y `t - 2/60` con alfa 0,25 y 0,12 (el cuadro es función de t: puedes pedir el pasado).

## 5. Puesta en escena y cámara
- Sujeto ≥ 40 % del alto útil, contraste fuerte con el fondo, de 3/4 o perfil antes que de frente. Varía la escala entre escenas (general, medio, detalle): el mismo objeto centrado y de frente en todas es el error más visto.
- El rótulo entra DESPUÉS de que la acción se asienta y donde la acción no está; nunca sobre el sujeto ni sobre otro texto. Texto ≥ 50 px.
- La cámara se mueve porque algo pasó (revelar, seguir, remarcar) y descansa ≥ 1 s entre movimientos: empuje 1 → 1,1-1,2 en 2-4 s con inOut; temblor solo en el impacto (≤ 0,4 s).
- 2.5D con 3 capas mínimo. Paralaje: fondo 0,2 · medio 0,5 · sujeto 1 · primer plano 1,3. Lo lejano, más chico, más arriba y con menos contraste.
- Objeto hilo: termina el plano con el objeto donde, del tamaño y color con que lo recibe la escena siguiente, o sácalo por el lado por donde entra allá.

## 6. No
Todo lineal · todo a la vez · todo con pop desde escala 0 · un seno como único movimiento · cámara que nunca para · rótulos sobre la acción · colores fuera de `paleta` · piezas cortadas contra un borde lateral · medio cuadro vacío.
