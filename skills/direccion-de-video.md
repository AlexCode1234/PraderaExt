---
name: Dirección de video
description: Cómo dirige un bot una pieza de video desde una idea (no desde una plantilla fija): gancho de contraste, golpes de 2 a 3,5 s, estructura, qué formato y qué herramienta usar, color, luz y sombra, texto, cierre y la revisión con hoja de contacto
triggers: dirigir video, direccion de video, director de video, hoja de contacto, gancho de contraste, golpes por cuadro, lamina con camara, camara virtual, pantalla dividida, estilos de casa, atmosfera de video, video dirigido, autocritica del video
---
Una pieza dirigida se decide desde la idea (gancho, ritmo, formatos, color, cámara, cierre); no se rellena una plantilla. Todo se dibuja por código, sin modelo de video, GPU ni red. El motor comprueba las reglas que trae el prompt del Director y devuelve el motivo si fallan; esto es el criterio para armar o corregir el plan a mano. Cámara, luz y montaje: «Cámara, luz y montaje»; sonido: «Diseño de sonido para video dirigido».

## Qué formato, cuándo
- Contrastar dos cosas: `comparador` (divisor que barre 3-4 s) o `dividida` con 2 franjas. Persona + prueba, o varias ideas a la vez: `dividida` de 2 o 3 franjas.
- Explicar un sistema en un plano: `lamina`; la cámara recorre las zonas y con `golpes` la zona j llega en el golpe j.
- Prueba visual barata: `terminal`, `tarjeta-codigo`, `ventana-app`. Cifra que impacta: `contador`; comparar valores: `tabla-barras`; avance: `progreso`; galería rápida: `tira-film`.
- Escena con personajes: `historia`. Calidez o juego: `paisaje` en pixel art. Ánimo de lugar y hora: `atmosfera`.

## Color, luz y texto
- Paleta corta por el ánimo del tema: fondo + neutro + 1 o 2 acentos; saturación alta solo en el foco; complementarios para una oposición. Cinco puntos de partida, no plantillas: sistema oscuro `#0B0E14` + `#4FD1C5` · brutalista claro `#EFEEEA` + `#D93A2B` · editorial cálida `#F5EFE6` + `#F26B1D` · noche neón `#0B1226` + `#B070FF` · bosque pixel `#6B8E23` + `#E6C34A`.
- Una sola lógica de luz por pieza: brillo de acento (`direccion.casa` en `brillo`) o sombra dura (`brutalista`), nunca las dos. En escenas con atmósfera, sombras hacia el lado contrario a `atmosfera.luz`. Sobre imágenes, `direccion.luz` con velo para que el texto se lea.
- Subtítulo en caja, 2 a 4 palabras en mayúsculas con la clave en el acento, 150-250 ms antes de la voz. Títulos de 1 o 2 palabras; el texto largo va en piezas, no en un bloque. Nada fuera de la zona segura.

## Revisión con hoja de contacto
Tarjeta `video` con `"hoja":"si"`: tras renderizar deja `<video>-hoja.jpg` (N cuadros repartidos) y `{{steps.<saveAs>Hoja}}` con métricas medidas sobre los cuadros reales: duración de cada golpe, % de instantes casi idénticos a los de 0,2 s antes (video **quieto**: máx. 40 %), variedad de formatos, presencia de imagen/personaje/pieza, contraste del texto, texto cortado o fuera de la zona segura, personajes superpuestos o cortados, peso por segundo (el codificador apunta a ~6,5 Mbit/s en 1080x1920: ~4 MB cada 5 s). En el Director, `"revisar":"si"` dibuja el plan, lo mide y deja que la IA lo corrija **una sola vez**.

## Las reglas que el motor comprueba (detalle)
1. **Gancho de contraste en los primeros 2 s**: nunca un logo ni un título quieto. Abre con `gancho` (frase fuerte), `comparador`/`antes-despues`, `dividida`, `terminal` que se teclea, `contador`, `lamina`, imagen con cámara o un personaje.
2. **Golpes visuales de 2 a 3,5 s** (1,2 a 1,6 s en una galería rápida con `tira-film`). Una frase completa puede abarcar varios golpes: revela el objeto, un detalle y su consecuencia mientras la voz sigue. No cortes la narración cada siete palabras. Se pueden declarar por escena: `"golpes":[{"de":0,"a":2.4,"que":"el dato"},{"de":2.4,"a":4.8,"que":"revelar la consecuencia"}]` en segundos, o en cuadros con `"22f"` / `"en":"cuadros"`; el motor los respeta al cuadro.
3. **Al menos 3 formatos distintos** y ninguno tres veces seguidas.
4. **Fondo no liso** en la mayoría de las escenas (`direccion.fondo`: malla, degradado o patron) o formatos con imagen, lámina, dividida o personajes.
5. **Un movimiento de cámara en cada escena de más de 3 s** (`"camara"`: acercar, alejar, izquierda, derecha, arriba, abajo, orbita) salvo formatos que ya se mueven (lamina, comparador, tira-film, historia, paisaje, terminal, contador…).
6. **Cierre** con un llamado a la acción en caja grande: la última escena es `cta`.
7. **Paleta corta**: fondo + neutro + 1 o 2 acentos (`direccion.paleta {fondo, texto, acento, acento2}`); el motor garantiza contraste 4,5:1 del texto.
8. **Imágenes**: con «Imagen local» configurada, pide de 1 a 3 (ver el skill de dirección de imagen) y úsalas con `camara` y `direccion.luz`; sin ella, compensa con piezas hechas por código y **nunca** armes el video con puras escenas de texto.

Si el plan no cumple, el motor devuelve el motivo y la IA reintenta (2 veces); tras eso corrige por código lo que se puede (paleta, fondo, cámara, luz, cierre) y avisa; si tampoco alcanza, usa una dirección segura derivada del tema.

### Noticias técnicas basadas en un post
El post puede incluir un crédito o enlace para identificar el origen; consérvalo en ese texto sin leerlo ni convertirlo en placa del video. Contrasta el contexto que necesites para explicar con precisión y atribuye las afirmaciones. Explica el mecanismo con un diagrama de entrada → proceso → resultado y marca «Esquema» cuando el código no sea evidencia de una ejecución. Para mostrar un proveedor o modelo, usa imágenes conceptuales pertinentes y rótulos de texto con su nombre; no dibujes logos oficiales.

Separa las promesas del proveedor de las mediciones. Una comparación de barras requiere magnitudes con la misma unidad, condiciones y base. Un índice relativo anunciado, por ejemplo Carbon = 1× y Neon = hasta 3× según Google, puede representarse como barras si el rótulo dice que es un índice anunciado y no una medición independiente. No mezcles costo o contexto con esa escala de velocidad. Di qué prueba repetible haría falta para medir la calidad: misma tarea y criterio de evaluación.

Atmósfera (en `direccion.atmosfera` o por escena): `{"hora":"dia|amanecer|mediodia|atardecer|penumbra|noche","clima":"ninguno|lluvia|niebla|lluvia-niebla","luz":"izq|der","luna":true,"bucle":true,"cambios":[{"t":6,"hora":"noche"}]}`. La hora tiñe todo con un multiplicador de color y cada cambio hace una transición de ~1 s. Con `bucle:true` el estado en el último cuadro es igual al del primero (úsalo en una pieza sin entradas animadas, como un `paisaje`, y apaga el grano con `direccion.luz.grano:0`).

## 6. Tres planes completos y distintos entre sí
Explicar, sin imágenes (piezas por código, casa brutalista, sin voz):
```json plan
{"titulo":"Atención al cliente sin perder el trato","guion":{"aspecto":"9:16","estilo":"suizo","subtitulos":{"modo":"off"},
 "direccion":{"paleta":{"fondo":"#EFEEEA","texto":"#111111","acento":"#D93A2B","acento2":"#111111"},"casa":"brutalista","ritmo":"medio","transicion":"cortina","fondo":{"tipo":"patron","patron":"puntos"},"semilla":21},
 "escenas":[
  {"formato":"terminal","dur":3,"datos":{"titulo":"~/atencion","lineas":[{"texto":"responder --tono cercano"},{"texto":"3 canales listos","prompt":false,"etiqueta":"ok"}]}},
  {"formato":"lamina","datos":{"titulo":"El camino de un mensaje","zonas":[{"id":"a","titulo":"Llega","texto":"Correo, web o chat","icono":"chat"},{"id":"b","titulo":"Se entiende","texto":"La IA lee el motivo","icono":"lupa","acento":"acento2"},{"id":"c","titulo":"Se responde","texto":"Con tu voz y tus datos","icono":"cohete"},{"id":"d","titulo":"Tú apruebas","texto":"Nada sale sin tu visto bueno","icono":"check"}]}},
  {"formato":"contador","dur":3.5,"datos":{"valor":70,"sufijo":" %","etiqueta":"menos tiempo en responder"}},
  {"formato":"cta","dur":3,"datos":{"texto":"Pruébalo en *tu negocio*","accion":"Empezar hoy"}}]},
 "imagenes":[],"musica":{"genero":"corporativo","energia":"media","descripcion":"light pulse, no vocals"}}
```
Vender, con imágenes locales (luz, velo y cámara; casa collage):
```json plan
{"titulo":"Café de especialidad","guion":{"aspecto":"9:16","estilo":"editorial","subtitulos":{"modo":"frase","estilo":"caja","palabras":3,"adelanto":0.2},
 "direccion":{"paleta":{"fondo":"#F5EFE6","texto":"#111111","acento":"#F26B1D","acento2":"#1D6BF2"},"casa":"collage","ritmo":"rapido","transicion":"zoom","fondo":{"tipo":"degradado","angulo":100},"luz":{"velo":"abajo","vineta":0.3,"grano":0.06},"semilla":8},
 "escenas":[
  {"formato":"imagen-fondo","dur":3,"camara":"acercar","datos":{"texto":"El café que *despierta*","sub":"Tostado esta semana"},"voz":"Tostado esta semana, en tu taza."},
  {"formato":"tira-film","dur":7,"datos":{"cuadros":[{"texto":"Grano","etiqueta":"01"},{"texto":"Tueste","etiqueta":"02"},{"texto":"Molienda","etiqueta":"03"},{"texto":"Taza","etiqueta":"04"}]}},
  {"formato":"imagen-fondo","dur":3,"camara":"alejar","datos":{"texto":"Del tostador a *tu casa*"},"voz":"Del tostador directo a tu casa."},
  {"formato":"cta","dur":3,"datos":{"texto":"Pídelo *hoy*","accion":"Ver el café"}}]},
 "imagenes":[{"escena":1,"prompt":"Close-up shot of a ceramic cup of specialty coffee on a rough wooden table, 85mm lens with shallow depth of field, soft warm side light from a window at golden hour, amber and cream color palette with deep brown shadows, steam rising, fine film grain texture. No text, no logos, no brands, no real people."},{"escena":3,"prompt":"Wide shot of an empty cozy coffee roastery at dawn, 35mm lens, hard backlight through dusty air creating long shadows, teal and orange palette, burlap sacks and brushed metal textures, matte finish. No text, no logos, no brands, no real people."}],
 "musica":{"genero":"lofi","energia":"media","descripcion":"warm acoustic loop, no vocals"}}
```
Informar (noticia), con comparador, pixel art y atmósfera:
```json plan
{"titulo":"Récord de lluvia en la región","guion":{"aspecto":"9:16","estilo":"neon","subtitulos":{"modo":"off"},
 "direccion":{"paleta":{"fondo":"#0B1226","texto":"#E8EEF8","acento":"#B070FF","acento2":"#3DE8C8"},"casa":"brillo","ritmo":"medio","transicion":"fundido","fondo":{"tipo":"malla"},"semilla":5},
 "escenas":[
  {"formato":"contador","dur":3.5,"camara":"acercar","datos":{"valor":142,"sufijo":" mm","etiqueta":"de lluvia en 48 horas"}},
  {"formato":"comparador","dur":5,"datos":{"antes":{"titulo":"Hace un mes","texto":"El río casi seco"},"despues":{"titulo":"Hoy","texto":"El río desbordado"},"barrido":3}},
  {"formato":"paisaje","dur":3.5,"atmosfera":{"hora":"penumbra","clima":"lluvia"},"datos":{"tipo":"rio","hora":"penumbra"}},
  {"formato":"cta","dur":3,"datos":{"texto":"Sigue la *cobertura*","accion":"Leer más"}}]},
 "imagenes":[],"musica":{"genero":"lofi","energia":"baja","descripcion":"soft rain ambience, no vocals"}}
```

## Un video nuevo cada día: la tarjeta «Plan del día»
Si el flujo hace un video por horario (por ejemplo «una noticia cada mañana»), no dejes la variedad a la suerte de la IA: pon antes del Director una tarjeta lógica `{"op":"plan-dia","modo":"plan","fecha":"","usados":"{{steps.historial}}","saveAs":"plan"}` (`historial` es una «Variable guardada» con lo ya hecho: `{fecha, tipo, combo, tema}`) y pásale el plan al Director con su campo `"plan":"{{steps.plan}}"`. El CÓDIGO fija el tipo de pieza (noticia con imágenes y lámina · explicación con pantalla dividida y terminal · antes y después · historia con personajes · dato grande con atmósfera · pixel art), el estilo de casa, la paleta, el ritmo, la transición, la música y la atmósfera según la fecha, sin repetir lo de los últimos 14 días; el Director recibe el plan como restricciones, se exigen sus formatos y el motor lo impone al final. `{{steps.plan.operacion}}` vale `historia` o `video`: con un «Según el valor» entra al Guionista o al Director. Con `"modo":"legible"` la misma tarjeta escribe el plan de dirección (escena a escena) como texto. Plantilla de ejemplo: `video-diario-tecnologia`.

En explicaciones con rótulos, código o gráficos, conserva el encuadre del texto. Anima las barras, el contenido o la cámara de la imagen (`datos.camara` en `imagen-fondo`) en lugar de desplazar toda la escena y cortar letras en el borde.
