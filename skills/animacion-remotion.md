---
name: Animación Remotion (kit de Pradera)
description: Cómo escribe el animador una escena con la técnica «remotion» — un TSX por escena desde las plantillas titular, lista, grafico, ui-mock y contador del estudio; un elemento héroe grande que cambia de estado todo el plano (lo que mide el juez), tiempos en cuadros, texto legible en teléfono y la lista blanca de imports
triggers: remotion, tipografía cinética, titular limpio, ui de app, pantalla de app, gráfico animado, contador, lista animada, tsx
---
## Cuándo es Remotion
Donde manda la LECTURA: gancho tipográfico, titular limpio, UI o pantalla de app, lista, gráfico o cifra que cuenta. La escena ENTERA es un clip de React (2D); no es para personajes que actúan. Ganó en legibilidad pero perdió en movimiento: varias escenas fallaron `movimiento-real` con 8-31 % por textos chicos en un panel quieto mientras solo flotaban las formas del Marco.

## Movimiento que el juez sí cuenta
El clip pasa por `movimiento-real` y `toma-sostenida`. El juez descuenta el movimiento global: escalar o trasladar el contenedor entero (tu «cámara») no cuenta, y las formas del Marco en los márgenes tampoco. Cuenta un elemento GRANDE que cambia de estado:
- Un héroe por escena de ≥ 50 % del ancho de la `<Zona>`: una barra que crece 300-600 u, una tarjeta que cruza, una cifra de 160-240 u que cuenta, una UI que cambia, un trazo que se dibuja (`@remotion/paths`).
- Cadena sin huecos: cada 1,5-2,5 s pasa la siguiente cosa (una franja de acento barre una palabra, un ítem se activa y el anterior se apaga). Nunca más de 0,4 s sin que algo grande cambie, salvo 9-15 cuadros de pausa antes del remate.
- La acción principal ocurre antes de la mitad; la segunda la desarrolla, no se congela.

## Tiempos y curvas (30 fps)
Entrada 12-20 cuadros con `ease.out`, desde escala 0,96 y no 0; escalonado 3-5 cuadros entre piezas; `springs.vivo` chips y barras, `springs.suave` cajas grandes, `springs.rebote` solo si es juguetón; ease.in solo para salidas (65-75 % de la entrada); `ease.inOut` para lo que viaja dentro del cuadro. El sub-movimiento va encima de la acción, nunca en su lugar.

## Legibilidad en teléfono
- Una idea por pantalla. Titular de 4 a 10 palabras en 96-130 u; cifra héroe 160-240 u; todo lo legible ≥ 50 u. La voz va en subtítulos: en pantalla va la idea, no la frase.
- Texto cinético: entra por palabra cada 3-4 cuadros, sube 30-40 u desde una máscara (contenedor con overflow oculto) y queda quieto ≥ 1 s para leerse.
- Todo dentro de `<Zona>` (libres arriba 14 % y abajo 20 %). Colores SOLO de `paleta` (fondo, texto, acento, acento2; matices con opacity): nada de hex escritos a mano. Acento para UNA cosa por pantalla. Tamaños siempre × `u`.

## Plantillas (parte de una y cámbiala)
- titular: `<Titular kicker texto resalta />`, el gancho o un titular limpio.
- lista: `<Lista titulo items />`, de 3 a 5 puntos; el indicador recorre solo.
- grafico: `<Grafico etiquetas valores resalta />`, cifras SOLO del dossier.
- ui-mock: `<UiMock titulo mensajes />`, una app o un chat con turnos y citas [n].
- contador: `<Contador valor prefijo sufijo etiqueta />`, la cifra que cuenta.
Combínalas o escribe piezas con `useEscena`, `progreso`, `resorte`, `entra` y `onda`:
```tsx
const { frame, fps, u, paleta } = useEscena();
const b = progreso(frame, 40, 30, ease.inOut), marca = progreso(frame, 85, 24);   // B crece a los 1,3 s; a los 2,8 s el acento barre la cifra
return (<Zona gap={36 * u}>
  <div style={{ width: 860 * u * (0.2 + 0.7 * b), height: 150 * u, background: paleta.acento, borderRadius: 24 * u }} />
  <div style={{ position: "relative", fontFamily: FUENTES.titular, fontSize: 200 * u, color: paleta.texto }}>{Math.round(72 * b)} %
    <div style={{ position: "absolute", left: 0, bottom: 20 * u, height: 40 * u, width: `${marca * 100}%`, background: paleta.acento2, opacity: 0.6 }} /></div>
</Zona>);
```

## Movimiento del kit (no reescribas resortes ni cascadas)
- `<Entrada tipo="sube|baja|izquierda|derecha|pop" desde={70} retraso={8}>` entra con resorte; `<Escalonado paso={4}>` hace entrar a sus hijos en cascada.
- `<Heroe>` mantiene vivo al protagonista (respira y deriva); `<Deriva semilla>` flota con `@remotion/noise`, una semilla por pieza.
- `<Estela ancho alto>` y `<Desenfoque ancho alto>`: caja en u por donde se mueve el hijo; solo en lo que cruza el cuadro (render más lento).
- `<TextoAjustado texto ancho max>`: una línea que cabe en `ancho` (fitText).
```tsx
<Zona gap={30}><TextoAjustado texto="Ahorra el doble" ancho={880} />
  <Heroe><Contador valor={72} sufijo=" %" /></Heroe>
  <Escalonado paso={5} tipo="izquierda" retraso={14}><Chip texto="Rápido" /><Chip texto="Simple" /></Escalonado></Zona>
```

## Reglas del motor (Remotion 4)
- Cada cuadro se dibuja suelto: todo valor animado sale del cuadro actual con `progreso`, `resorte` u `onda`. Transiciones y animaciones CSS o clases de animación no se renderizan bien.
- Acota siempre (los ayudantes del kit ya lo hacen): una interpolación sin tope sigue creciendo fuera de su tramo.
- Varios momentos en una escena: `<Sequence from durationInFrames>` o `<TransitionSeries>` (de @remotion/transitions). Una transición de N cuadros ACORTA el total en N: dos tramos de 60 con fundido de 15 duran 105; ajusta los tramos para que la suma dé la duración de la escena.
- Mueve piezas enteras con translate, scale y opacity; no animes el ancho o la posición de un TEXTO (rehace el flujo y tiembla). Las barras sí cambian de ancho: son el dato.
- Mide el texto con la fuente ya cargada (`<TextoAjustado>`); nunca estimes el ancho por número de letras.
- Jerarquía, duración de lectura y golpe en la palabra: skill de motion editorial. Formas de gráfico y formato de cifras: skill de datos.

## Lo que no pasa la validación
Imports fuera de remotion, react, el kit y @remotion/transitions, shapes, paths, noise, layout-utils o motion-blur (los seis están instalados en el estudio). Prohibido: fs, procesos, red (fetch, WebSocket), window, document, setTimeout, delayRender, eval, constructor/prototype; URLs (http, file, data) o rutas con «..»; un archivo sin `export const Escena`. Si el render falla, corrige ESO y entrega el archivo completo.
