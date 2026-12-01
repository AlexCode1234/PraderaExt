---
name: Historias con personajes
description: Videos de historias cortas con personajes que conversan y se mueven entre escenarios, con cámara, luz, expresiones, gestos, voces y música; títeres 2D dibujados por código, personajes de imagen y modelos 3D; el Guionista con IA escribe la historia
triggers: historia, historias, cuento, personaje, personajes, dialogo, conversan, conversacion, monitos, animacion, animar, escenario, escenarios, camara, luz, sombras, expresiones, guionista, avatar, presentador, titere, titeres, 3d
---
Una historia es un guion de video (tarjeta `video` con `scene:"guion"`) con un elenco en `historia` y escenas de formato `historia`. Todo se dibuja por código dentro del equipo: sin modelos de video, sin GPU, sin red. Para que la IA la escriba sola usa la tarjeta **Guionista** (`kind:"director"`, `op:"historia"`) y la plantilla «Historia con personajes».

```json
{"estilo":"vidrio","aspecto":"9:16","subtitulos":{"modo":"frase"},
 "historia":{"personajes":[{"id":"lola","nombre":"Lola","tipo":"vector","apariencia":{"cuerpo":"redondo","color":"#e4572e","pelo":"corto","accesorio":"gafas"},"voz":{"velocidad":2}},
                           {"id":"tomas","nombre":"Tomás","tipo":"vector","apariencia":{"cuerpo":"anguloso","color":"#2e86ab","accesorio":"corbata"},"voz":{"velocidad":-2}}],
             "escenarios":[{"id":"cafe","fondo":"interior","luz":"calido"},{"id":"calle","fondo":"calle","luz":"noche"}]},
 "escenas":[{"formato":"historia","datos":{"escenario":"cafe","camara":"plano-medio","acciones":[
   {"quien":"lola","dice":"Hola Tomás, ¿viste lo que hizo el robot?","expresion":"feliz","gesto":"saludar"},
   {"quien":"tomas","dice":"¡Es increíble!","expresion":"sorprendido","camara":"primer-plano"},
   {"quien":"lola","sale":"izq"}]}}]}
```

## Personajes (`historia.personajes`, máx. 6, ids cortos sin espacios)
- **vector**: títere 2D paramétrico, idéntico en todas las escenas. `apariencia`: `cuerpo` redondo | anguloso | pixel · `color`, `piel` · `pelo` ninguno | corto | largo | punta + `colorPelo` · `accesorio` ninguno | sombrero | gafas | corbata | lazo | capa | antenas + `colorAccesorio` · `altura` y `ancho` (0,7 a 1,4). Parpadea, respira, camina al entrar o salir y mira hacia quien habla. La BOCA se abre según la **amplitud del audio real** de su línea (cerrada en silencio); sin audio, se mueve con un patrón de habla.
- **imagen**: tus imágenes o las de «Imagen local», una por expresión: `imagenes:{neutral:"a.png", feliz:"b.png"}` (con una sola se usa para todas). Fondo liso (se recorta por color: `fondoClave`, `tolerancia`) o PNG con transparencia. Rebota al hablar, se inclina y cambia de imagen según la expresión. **No hay sincronía de labios** con imágenes.
- **3d**: `modelo` samoyedo | gata | robot (los GLB que ya trae Pradera). Se dibujan con three.js en el Chrome sin cabeza (WebGL por software, sin GPU): caminan con su clip `walk`, saludan con `wave`, celebran con `celebrate`; al hablar rebotan y muestran ondas. Sin expresiones de cara ni labios. Cada cuadro tarda unos 25 ms por personaje.
- Personajes ORIGINALES: nunca de marcas, películas ni personas reales.
- `voz` por personaje: `{conexion?, voz?, velocidad?}`. La conexión de voz (también ElevenLabs) y el id de voz salen de la conexión de la tarjeta de video (`narrarCon`, `narrarVoz`) si el personaje no trae la suya; con la voz del equipo, `velocidad` (-10 a 10) distingue a los personajes. El Guionista NO inventa ids de voz.

## Escenarios (`historia.escenarios`, máx. 6)
`fondo`: interior | calle | campo | espacio | escritorio (dibujados por código, con capas de paralaje que se mueven con la cámara) | degradado | patron | imagen (una imagen tuya o de «Imagen local»). `luz`: dia | atardecer | noche | tenso | calido (tinte, viñeta, sombra proyectada bajo los personajes y luz de contorno). Los colores salen de la paleta del estilo y de `direccion`.

## Acciones (en orden, máx. 30 por escena)
`{quien, dice, expresion?, gesto?, camara?}` · `{quien, entra:<lugar>, desde?}` · `{quien, sale:izq|der}` · `{quien, mueve:<lugar>}` · `{narrador:true, dice}` · `{pausa:seg}` · `{titulo, texto?}` · `sfx:"archivo"` en cualquiera. Lugares: izq, centro-izq, centro, centro-der, der o un número de 0 a 1. Quien no entra con `entra` está en escena desde el principio. Expresiones: neutral, feliz, sorprendido, triste, enojado, pensando, guiño. Gestos: saludar, señalar, asentir, saltar, encogerse.
Cámaras (por escena y por acción): plano-general, plano-medio, primer-plano (sobre quien habla), acercar, alejar, paneo, seguimiento, sacudida. Entre escenas, `transicion` como en cualquier guion (corte, fundido, barrido, empuje, zoom…).

## Voz, globos y subtítulos
- Cada línea `dice` se sintetiza antes del render (con `"narrar":"si"` en la tarjeta) y la acción **dura lo que dura su audio**. Sin voz, la acción dura lo que se tarda en leer.
- «Globos de texto» junto al personaje, con el texto que aparece al ritmo de la lectura: `historia.globos` `"auto"` (solo si no hay voz), `"si"` o `"no"`. El narrador va en un recuadro abajo. Los subtítulos (`subtitulos`) y el `.srt` salen como en cualquier video.
- Música: archivo (por ejemplo hecho con la tarjeta ElevenLabs `musica`) en `audio.musica.archivo`, que baja sola mientras alguien habla, o la generada por código (`audio.musica.genero`). La música por escena no existe: es una por video.
- Estilo global: `estilo` y `direccion` (paleta con contraste garantizado, tipografía, ritmo, luz, semilla) funcionan igual que en el resto de los videos. Misma semilla y mismo guion = mismo video.

## Cómo escribir una buena historia corta para este motor
1. Una premisa, dos o tres personajes distintos a la vista (cuerpo, color y accesorio diferentes) y uno o dos lugares. Inicio, un giro y un cierre en 20 a 45 s.
2. Líneas cortas (6 a 16 palabras) que se alternan; la emoción va en `expresion` y el énfasis en un `gesto`; no repitas el mismo gesto.
3. Plano general para ubicar, primer plano para lo importante, `seguimiento` cuando alguien camina; cambia de lugar con una transición y una luz distinta (noche, atardecer) para marcar el paso del tiempo.
4. Hasta 3 imágenes de fondo (una por escenario con `fondo:"imagen"`): cada una tarda cerca de 1 minuto en «Imagen local» y se generan de a una; su prompt va en inglés, sin personas, sin texto, sin logos.

## Límites honestos
- Los títeres vector son simples (cuerpo geométrico); no son personajes de película. La boca se mueve por amplitud: no hay sincronía de labios real, con ningún tipo de personaje.
- Los 3D son los tres modelos de la pradera: no se cargan modelos propios ni se animan expresiones de cara.
- Máximo 12 escenas, 6 personajes, 6 escenarios, 30 acciones por escena y 120 s en total. Un video de 40 s con voces tarda unos minutos en dibujarse.

## Lo nuevo en la 0.22
- **Acciones de acción**: `gesto` lanzar | golpear | atrapar | esquivar | festejar, con `hacia` (otro personaje), `reaccion` (atrapar | esquivar) y `detencion` (cuadros congelados en el contacto, 0 a 12). Llevan anticipación, arco, solape, estirar y encoger, estela, chispa y onda (skill **Animación de personajes**).
- **Puestos**: `fondo-izq`, `fondo`, `fondo-der` (plano de atrás). Dos personajes nunca quedan en el mismo lugar: el motor reubica al que llegó después y lo avisa. Máximo 3 por plano en vertical.
- **Primer plano que no corta**: la cámara encuadra de cabeza a pecho dentro de la zona segura (a los dos si están cerca).
- **Escenarios por código**: interior, calle, campo, espacio, escritorio, bosque, playa, aula, azotea y, en pixel art, bosque-pixel y rio-pixel. `luz`: dia, atardecer, noche, tenso, calido, amanecer, penumbra. Entre escenarios distintos el corte es un whip-pan (cámara en movimiento).
- **Personaje**: `luz` (color de su luz propia sobre el suelo) y `ancla` (2 o 3 rasgos fijos de su silueta).
- **Reglas del Guionista**: al menos 2 escenarios con la hora del día marcando el arco, una silueta ancla por personaje, la cámara cambia con quien habla (`camara` en al menos la mitad de las líneas de diálogo) y el contacto físico (golpear, atrapar) se reserva para el clímax.
- `atmosfera` y `golpes` valen también en las escenas de historia (lluvia, niebla, hora del día; golpes por cuadro).
