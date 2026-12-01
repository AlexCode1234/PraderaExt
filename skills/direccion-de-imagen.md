---
name: Dirección de imagen
description: Cómo describir una imagen para «Imagen local» con dirección de fotografía (encuadre, lente, luz principal y de contorno, hora, paleta, textura, profundidad de campo) y cómo mantener un personaje reconocible entre imágenes
triggers: direccion de imagen, prompt de imagen, describir una imagen, direccion de fotografia, imagen cinematografica, lente y luz, hoja de personaje, silueta ancla
---
La tarjeta **Imagen local** (`kind:"localimage"`) genera UNA imagen en este equipo con stable-diffusion.cpp (~1 minuto, de a una). La calidad depende del texto: una imagen con intención se ve dirigida; una con adjetivos sueltos se ve genérica. El Director de video exige este estilo cuando Imagen local está configurada (lo averigua mirando que el programa y los modelos existan, sin generar nada) y rechaza prompts que no nombren al menos **4 de estos 6 elementos**.

## La receta (en inglés, 40 a 90 palabras)
1. **Encuadre**: close-up, medium shot, wide shot, macro, overhead, low angle, over-the-shoulder.
2. **Lente y foco**: 24 mm (amplio, escala), 35 mm (natural), 85 mm (retrato, fondo suave), shallow depth of field, bokeh; evita el ojo de pez salvo que busques energía.
3. **Luz principal y de contorno**: dirección y dureza. «soft side light from a window», «hard rim light from behind», «overcast diffused light», «neon glow from the left». Una luz principal; la de contorno separa al sujeto del fondo.
4. **Hora**: golden hour, blue hour, dawn, midday, night, overcast afternoon. La hora decide el color de la luz.
5. **Paleta coherente con la del video**: nombra los colores («teal and orange», «cream and deep brown», «magenta and cyan»). Que coincida con `direccion.paleta` para que imagen y texto sean una sola pieza.
6. **Textura**: film grain, matte, brushed metal, rough concrete, burlap, paper. Da materialidad.
Cierra siempre con: `No text, no logos, no brands, no real people.` (el motor la agrega si falta). Sin texto escrito en la imagen: el texto va en el video. Sin personas reales ni famosas.

## Ejemplos
- Producto: «Close-up shot of a ceramic cup of specialty coffee on a rough wooden table, 85mm lens with shallow depth of field, soft warm side light from a window at golden hour, amber and cream color palette with deep brown shadows, steam rising, fine film grain texture. No text, no logos, no brands, no real people.»
- Lugar: «Wide shot of an empty cozy coffee roastery at dawn, 35mm lens, hard backlight through dusty air creating long shadows, teal and orange palette, burlap sacks and brushed metal textures, matte finish. No text, no logos, no brands, no real people.»
- Escenario de una historia (sin personajes): «Establishing shot of a quiet rooftop at blue hour, 24mm lens, deep indigo sky with warm window lights, soft diffused ambient light, cool navy and amber palette, concrete and weathered metal textures. No text, no logos, no brands, no real people.»

## Cómo se usa la imagen en el video
- `imagen-fondo` (o el fondo de un escenario de historia) con **`camara`** (acercar, alejar, orbita…) y **`direccion.luz`** (`velo: "abajo"`, `viñeta`, `tinte`): la imagen deja de ser un fondo quieto y el texto se lee. La paleta puede salir de la imagen: `direccion.paletaDesde:"imagen"`.
- El tamaño sigue el aspecto: 9:16 = 720x1280, 4:5 = 864x1088, 1:1 = 1024x1024, 16:9 = 1280x720.
- Máximo 3 imágenes por video; si no hay Imagen local, no las pidas: compensa con piezas hechas por código.

## Un personaje reconocible entre imágenes
El motor NO inventa consistencia en un generador de imágenes: la sostienes con el texto y con pocas, bien elegidas.
- **Silueta ancla**: 2 o 3 rasgos inconfundibles por personaje, idénticos siempre («trenzas bicolor + gargantilla», «rubio platino + chaqueta negra»). Escríbelos al principio del prompt de cada imagen y declara `ancla` en el personaje de la historia.
- **Vestuario fijo** por personaje; uniforme común para el fondo (los figurantes se vuelven intercambiables y esconden cualquier deriva).
- **Hoja de personaje**: genera primero UNA imagen del personaje de frente, fondo liso, y úsala (con `fondoClave`) como la imagen `neutral` de un personaje de tipo imagen; las demás expresiones, en la misma ropa. Con la misma `semilla` y el mismo texto, la imagen se repite.
- Planos cortos de primer plano (1 a 1,5 s): se corta antes de que el rostro cambie. Los dos protagonistas casi siempre juntos: cada uno ancla al otro.
- Evita dos personajes de perfil mirándose en plano largo y manos en primer plano.
- Si necesitas expresiones y gestos fiables, usa un **títere vector** (siempre idéntico, con expresiones y gestos de acción): es más consistente que cualquier imagen generada.
