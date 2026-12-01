---
name: Dirigir banda sonora y canción por escenas
description: Componer fondos, canción original y voces para un tráiler de libro, videojuego o pieza promocional, y ajustar el corte a la música real
triggers: banda sonora, canciones, cancion, letra original, componer por escenas, fondo musical, soundtrack, musica de fondo, voz con entonacion, trailer de libro, trailer de videojuego, videoclip
---
Antes de generar, escucha la historia. Marca el momento que debe recordar el espectador y el espacio que necesitan las palabras. Usa la tarjeta **Componer por escenas (ElevenLabs)** cuando haya una conexión ElevenLabs, plan compatible y autorización de gasto. Un borrador local puede usar la música del guion de Pradera.

### De la escena a la partitura

Para un avance de 16 segundos de un juego de exploración, una cartógrafa encuentra una puerta bajo un lago. Al principio se oye cada gota. Al tocar el mapa, una nota adquiere pulso. Cuando retrocede, vemos que toda la montaña es la puerta. El pequeño sonido del mecanismo puede volver más grave al final. Mantener el mismo motivo en arreglos distintos une los planos.

```json
{"kind":"eleven","id":"score","title":"El umbral","op":"partitura","writes":true,"path":"~/Pradera/audio/umbral-{{date}}.mp3","saveAs":"banda","plan":{"chunks":[
 {"text":"[Intro]","duration_ms":4000,"positive_styles":["instrumental","isolated felt piano, three-note motif","room for quiet narration"],"negative_styles":["vocals","drums"]},
 {"text":"[Build]","duration_ms":8000,"positive_styles":["instrumental","repeat the same three notes on low strings","muted percussion enters halfway"],"negative_styles":["vocals"]},
 {"text":"[Reveal]","duration_ms":4000,"positive_styles":["instrumental","one low brass accent","resolve and leave a long tail"],"negative_styles":["vocals"]}
]}}
```

Para canción con voz escribe letra original en `text` después de la etiqueta de sección y describe registro, articulación, idioma y fraseo en `positive_styles`. Quita la exclusión de voces en esas secciones. El modelo interpreta las indicaciones. La sección tiene de 3 a 120 segundos y el total puede llegar a 10 minutos. Para un acento de medio segundo utiliza un efecto en el montaje. Un golpe de corte no necesita una sección musical propia.

### Intérpretes, escenario y mezcla

- Conserva una ficha por personaje con silueta, vestuario, accesorio, escala y una referencia visual original. Diseña un escenario maestro con la posición de la luz. Cambia encuadre y distancia al personaje conservando estas referencias.
- Dirige la locución por intención y frase. Por ejemplo, en «La puerta… respira», deja aire antes de *respira* y acerca la segunda frase. Separa las tomas en líneas si necesitan duración o voces distintas. En una conexión ElevenLabs elige la voz por nombre. Usa etiquetas interpretativas solo si el modelo de voz elegido las admite, pues otros modelos pueden leerlas literalmente.
- Reserva la zona media para la narración. En `guion.audio.musica.archivo` usa el archivo devuelto por la tarjeta; ajusta `ganancia` y escucha al volumen de un teléfono. Si una frase se pierde, quita instrumentos durante esa sección antes de subir toda la voz.
- Con la tarjeta **Escuchar** mide el archivo terminado, localiza golpes y silencios y compara con los cortes reales. Offset entre golpe y corte, comprensión de la última sílaba y cola del último sonido son tres cosas distintas que revisar. Para un videojuego que debe volver en bucle, escucha también la unión entre final y principio.
- En el promocional, sincroniza el acento con una prueba visible del producto. En una historia, úsalo para revelar una decisión del personaje. Reserva el corte más rápido para una de esas dos funciones.

Las recetas oficiales de ElevenLabs están en https://github.com/elevenlabs/skills y la estructura de composición en https://elevenlabs.io/docs/eleven-api/guides/how-to/music/composition-plans .
