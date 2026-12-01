# Guion claro y dirección por contenido

El Director y el Guionista reciben un contrato común: gancho concreto, explicación, ejemplo visible, consecuencia o remate y acción relacionada. La voz se escribe primero como relato continuo. Los golpes de cámara y composición ocurren dentro de las frases; no limitan cada voz a siete palabras.

La etapa de video carga `direccion-guion` y `direccion-de-video`. La de historia carga guion, historias, continuidad y animación de personajes. Se reparte un presupuesto de 12 000 caracteres entre esas recetas, por párrafos completos; los detalles restantes se consultan por id. Una noticia que active otra receta no desplaza estas instrucciones de la etapa.

El respaldo sin IA conserva oraciones completas de la fuente y omite la cola de un resumen cortado. Selecciona menos ideas cuando falta tiempo. No produce una reescritura editorial equivalente a la IA y queda identificado como respaldo. Si no hay oraciones completas, usa un aviso neutral en vez de inventar el final.

En el Director, los textos que el catálogo recortaría vuelven al modelo para reescritura dentro de los reintentos existentes. La voz de escena de más de 600 caracteres y el diálogo de más de 300 se rechazan con una instrucción para dividirlos; no se truncan silenciosamente.

`comparador.barrido` es una duración en segundos. El antiguo `true` activa el barrido automático sin invalidar la pieza. Una `tabla-barras` con afirmaciones no numéricas, por ejemplo «3×», «Menor» y «1 millón», pasa a una lámina que conserva las etiquetas y valores; no se inventan números para construir un gráfico.

## Muestra reproducible

Desde la carpeta del proyecto, con una imagen local existente y un prefijo de salida nuevo:

```powershell
node scripts/render-muestra-guion.mjs --imagen 'C:/ruta/escenario.png' --out 'C:/ruta/muestra-nueva.mp4'
```

El ejemplo versionado está en `examples/guion-editorial/noticia-clara.json`. Es una muestra escrita por el equipo, con afirmaciones atribuidas a la fuente, voz de Windows, imagen existente, música por código, comparación animada, pantalla dividida y recorrido de cámara. No llama IA ni genera imágenes pagadas, no publica y conserva cualquier archivo existente con ese prefijo. Produce MP4, SRT, WAV de escucha, guion, hoja de contacto y evidencia.

Las pruebas puras se ejecutan con `npm run test:guion`. No abren navegador ni servicios. El render de muestra es una operación local separada. La hoja mide encuadre, contraste y movimiento: **no demuestra por sí sola que un guion se entienda**. La revisión debe leer todas las voces seguidas y mirar si cada escena muestra lo narrado. La cola de revisión conserva el video ya generado: un pendiente anterior no cambia retroactivamente.

Referencias de la receta: [YouTube Creators, primeros segundos](https://blog.youtube/creator-and-artist-stories/four-tips-to-hook-your-viewers/) y [Adobe, ritmo y continuidad en montaje](https://www.adobe.com/creativecloud/video/discover/edit-a-video.html). La escaleta y el criterio de comprensión son la adaptación editorial de Pradera.
