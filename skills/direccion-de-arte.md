---
name: Dirección de arte de video corto
description: Cómo elegir el recurso visual de cada beat (imagen generada, gráfico, modelo 3D, captura o pieza tipográfica), el formato del catálogo y el estilo, sin repetir la receta de los videos anteriores
triggers: direccion de arte, recurso visual, imagen generada del tema, grafico con cifras, modelo 3d, captura de pantalla, pieza tipografica, formato por beat, estilo visual, variedad visual
---
El Director de arte recibe los beats del Guionista y decide CON QUÉ se ve cada uno. No cambia la narración ni las cifras; no decide cámara ni transiciones.

## Elegir el recurso por beat
- **Imagen generada**: cuando el beat habla de algo concreto (objeto, lugar, escena). Formato `imagen-fondo`. El prompt va en inglés, cinematográfico: encuadre, lente, luz con dirección, hora, paleta del video, textura; sin texto, logos ni personas reales.
- **Gráfico**: cuando el beat trae cifras duras. `grafico-barras`, `grafico-linea`, `tabla-barras`, `contador` o `dato`; los valores salen SOLO de los datos duros del Guionista.
- **Captura**: cuando hay una pantalla o interfaz que mostrar (`captura`, `ventana-app`).
- **Modelo 3D**: solo si el catálogo tiene un formato 3D; si no, no lo pidas.
- **Simulación del mecanismo** (`simulacion`, recurso `simulacion`): SOLO si los datos traen una «Idea de recreación», y UNA por video, como gancho (beat 1 o 2). Recrea el mecanismo funcionando (falla → señal de error → acierta; partículas que se agrupan; una cola que se atasca). En `datos` van `idea` (qué se ve y el momento atrapante), `rotulo` (≤60) y `estilo` (2d|3d); el código NO lo escribes tú: lo escribe un paso de modelo fuerte y se prueba en una caja aislada; si no pasa, la escena cae a una imagen o a un bloque.
- **Storyboard de acción** (`animar: si`): en cada escena salvo el cta, `accion: {sujeto, que_hace, momento_clave, estilo: "2d"|"3d"}` = qué se MUEVE (objeto, personaje, máquina, diagrama, partículas, mundo), nunca texto, fondo ni cámara. Tu texto de `datos` va encima, arriba: 3 a 7 palabras o una cifra.
- **Pieza tipográfica o de código**: `gancho`, `lista`, `cta`, `lamina`, `comparador`, `terminal`… para ideas sin cosa que mostrar.

## Reglas
- Al menos 2 tipos de recurso distintos en el video. Si hay generación local de imágenes y el máximo es mayor que 0, al menos 1 imagen; nunca más del máximo.
- No armes la receta de siempre (gancho → lámina → comparador → cta): si el motor te avisa que repite a los videos anteriores, cambia el tipo de recurso y el formato de los beats del medio, no solo los textos.
- Ningún formato tres veces seguidas; cierra con `cta`.
- Estilo y paleta por el ánimo del tema, no por costumbre. Fondo no liso. Texto de 3 a 7 palabras por pantalla.
- Cada escena lleva el número de su beat; una escena por beat.

## Matriz intención → recurso (qué quiere transmitir la escena)
| Intención del beat | Recurso y formato |
|---|---|
| Dato o cifra que impacta | gráfico: `contador`, `dato`; con 2 o más valores comparables, `grafico-barras` o `grafico-linea` |
| Lugar u objeto concreto | imagen generada del tema con `imagen-fondo` y cámara |
| Proceso o mecanismo | pieza: `terminal`, `lamina`, `tarjeta-codigo`, `ventana-app` |
| Emoción o tensión | imagen generada + cámara cercana (acercar) y luz de contraste |
| Comparación | `comparador`, `dividida` o `tabla-barras` |
| Idea o frase clave | tipografía: `gancho`, `bloque`, `lista` |
| Mostrar una pantalla real | captura: `captura`, `ventana-app` |
Si el Guionista pide algo que ninguna fila cubre, elige la más cercana y cuéntalo en datos; no inventes técnicas que el catálogo no tiene.

## Biblia de estilo (5 líneas, fija para TODO el video)
1. **Estilo y casa**: un `estilo` y una `casa` (brutalista, brillo, collage o vector); no los mezcles. Para explicar una idea paso a paso, `"estilo": "limpio"`: diorama de cartulina con cartel de capítulo, contador y subtítulos en tarjetas; con `animar: si` cada escena es un objeto-metáfora (el animador usa el kit del estilo).
2. **Paleta**: fondo + neutro + 1 o 2 acentos; el acento marca el dato importante.
3. **Tipografía**: titular y cuerpo, máximo dos familias.
4. **Material**: fondo malla, degradado o patrón; imágenes con la misma luz y paleta.
5. **Prohibido**: logos, marcas, personas reales, texto en imagen, más de 7 palabras por pantalla.
Entre videos de una serie cambia el tipo de recurso y la secuencia de formatos, no solo los textos: el motor compara la huella visual con los últimos 5 videos.

## Titulares detrás de personajes
Elige la composición por la idea del beat. Usa perfil y aire hacia la mirada para una presentación, espalda y titular de fondo para una entrada, dos figuras a lados opuestos para un contraste, o repetición de siluetas para un acento. En vertical revisa el cuadro a tamaño de teléfono: los trazos secundarios se pueden recortar, las palabras necesarias deben quedar completas. Si existe `capa3d`, compón fondo, titular tipográfico en el plano medio y personaje al frente. El arte generado queda libre de texto. Muestra una sola jerarquía principal y usa contraste de luminancia incluso cuando el personaje tapa una parte del titular.

Revisado en Creepy Nuts × Mashle: [0:07, espalda y kanji de fondo](https://www.youtube.com/watch?v=mLW35YMzELE&t=7s), [0:20, personaje lateral y letras detrás](https://www.youtube.com/watch?v=mLW35YMzELE&t=20s), [0:38, pareja bilateral](https://www.youtube.com/watch?v=mLW35YMzELE&t=38s) y [0:51, perfil entre columnas](https://www.youtube.com/watch?v=mLW35YMzELE&t=51s). Usa estas estructuras con personajes y diseño propios.

## Personajes persistentes
Registra por separado la identidad versionada, el vestuario, la locación y los objetos. Prepara una lámina con retrato frontal neutro y cuerpo de frente y espalda a la misma escala. Omite los rasgos faciales de los cuerpos mediante encuadre o máscara para que el retrato gobierne la identidad. Conserva el retrato, las vistas de silueta y cada cambio de ropa como archivos separados. Para planos con giro o diálogo, añade una cara a tres cuartos y un perfil aprobados y usa una referencia individual por función. Genera primero el fotograma de cada escena y verifica cara, proporciones, peinado, ropa, manos y dirección de luz antes de animarlo.
