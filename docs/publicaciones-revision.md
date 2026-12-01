# Revisar publicaciones en Pradera

En la configuración de cada bot, **Publicaciones** ofrece **Publicar con revisión** (predeterminado) y **Publicar directamente**. Importar un bot conserva la revisión predeterminada; el modo directo se elige en el IDE.

La barra superior y el panel del bot abren **Publicaciones**. La bandeja muestra las piezas pendientes de todos los bots y un historial plegable. Cada pieza incluye destino, texto completo, enlace del post, imágenes o carrusel, video con controles y los subtítulos SRT cuando LinkedIn los encuentra junto al MP4.

Para escuchar la narración dentro del IDE, Pradera prepara una pista WAV local sincronizada con el video usando el Chrome/Edge ya instalado. Es una copia de escucha; el MP4 que se publica conserva su audio original. Esto evita la limitación de AAC del [webview de VS Code](https://code.visualstudio.com/api/extension-guides/webview#supported-media-formats). No usa modelos ni créditos de generación.

Con revisión, el motor guarda una copia de los medios y el punto de control antes de enviar nada. **Aprobar y publicar** retoma ese punto y envía las copias revisadas. **Rechazar** conserva la pieza en el historial sin publicarla y detiene un objetivo que esperaba esa publicación. Cerrar la pantalla mantiene la revisión pendiente. Recargar conserva los pendientes y requiere decidir de nuevo las aprobaciones todavía no consumidas.

El modo directo omite la espera de revisión y registra el intento y el resultado. Si se pierde una confirmación, no reenvía automáticamente: primero hay que comprobar la red y pulsar **Confirmé que no se publicó · volver a revisar**. Esta acción prepara otra revisión; no publica por sí sola.

Se cubren LinkedIn API, las tarjetas de publicación Facebook/Instagram y `web compose` con `publicar:"si"`. Los medios de la revisión son archivos locales. Para Meta, descarga primero los recursos que solo están en `url`, `urls` o `videoUrl` y usa `imagen`, `archivos` o `video`. Esto conserva una copia estable para ver y enviar. Los conectores y permisos de la red siguen siendo necesarios; la pantalla no simula el aspecto exacto de cada aplicación social.

No cambia las decisiones de código, correo ni otros efectos del objetivo. Una aprobación inmediatamente anterior a publicar y sin ramas propias se delega a la revisión del contenido final. También se reconocen las aprobaciones de publicación de las plantillas de fábrica anteriores (incluida la de Homura), para evitar preguntas duplicadas y respetar el modo directo. Las decisiones personalizadas mantienen sus ramas; `revisionPublicacion:false` conserva explícitamente una aprobación de fábrica que hayas convertido en una decisión distinta.

Validación por tarea: `npm run test:publicaciones` ejecuta unitarios puros con almacenamiento, archivos y envíos dobles; no se publican posts de prueba ni se consumen créditos de generación.
