# Pradera — estilos de video, catálogo navegable y arquitectura de guiones

Investigación y diseño (solo lectura; no se tocó código). Fecha: 2026-11-16. Autor: Kurisu (investigación).
Alcance: 1) catálogo de 34 estilos, 2) arquitectura estilo/formato/guion, 3) catálogo como producto (galería), 4) catálogo de animación, 5) catálogo de sonido, 6) formatos de anuncio, 7) restricciones y licencias, 8) recomendación por lotes, 9) pruebas.

Marcas: **[V]** = verificado hoy (repo local, descarga o búsqueda). **[H]** = hipótesis o dato de terceros sin medir/verificar. Todas las cifras de rendimiento de abajo son estimaciones por técnica, NO mediciones en este equipo.

---

## 0. Punto de partida verificado en el repo

| Hecho | Dónde | Consecuencia |
|---|---|---|
| Escena = `.html` con `window.pradera = { duration?, setup?, frame(t,i), audio?() }` sobre `<canvas id="stage">`; render cuadro a cuadro con WebCodecs + mp4-muxer; sin canvas cae al modo DOM por capturas (lento) | `src/runner/video.ts:14-26`, `media/video/pradera-render.js` (R.init, R.runCanvas) [V] | Todo estilo nuevo DEBE dibujar en canvas; el modo DOM queda prohibido para el catálogo. |
| Plantillas de fábrica = lista cerrada de 4 nombres | `src/runner/video.ts:40` (`VIDEO_SCENES`) [V] | Agregar "guion" es una línea; las 4 actuales siguen funcionando. |
| La página corre SIN red: solo pasan el `.html` de la escena, `pradera-video.js` y `data:`/`blob:` | `src/runner/video.ts:359-366` [V] | Fuentes empaquetadas NO pueden cargarse por `<link>`/`@font-face url()` a archivo. Camino correcto: Node lee el woff2, lo pasa en base64 (igual que el audio, `video.ts:383-388`) y la página hace `new FontFace(nombre, bytes)` + `document.fonts.add`. No genera petición de red. `R.init` ya espera `document.fonts.ready` antes de `setup` [V]. |
| Fuentes hoy: 4 roles del sistema (`display` = Impact/Arial Narrow…, `sans`, `serif`, `mono`) | `media/video/pradera-video.js:503-509` (`T.FONTS`) [V] | Falta registro de roles propios (`PV.text.register`). Impact no existe en macOS/Linux: el look cambia por equipo (riesgo de determinismo entre máquinas, ver §7). |
| Colores del tema llegan como `params.colores`; paleta pixel como `params.paleta` | `src/theme.ts:544` (`withThemeColors`), `src/theme.ts:557` (`withThemePalette`), `src/runner/engine.ts:711` [V] | El tema de UI ya alimenta el video; un "estilo de video" es un escalón más fino (ver §2.4: el tema solo da colores por defecto). |
| Tamaño configurable por paso (`width`, `height`), el motor acepta hasta 4096 y 60 fps | `src/runner/video.ts:314-320`, `engine.ts:711` [V] | Relaciones de aspecto 1:1, 4:5, 16:9 NO requieren cambios en el codificador; sí en las escenas (hoy asumen 1080x1920: `u = W/1080` y posiciones `H*0.47`). |
| Audio: chiptune por semilla + 5 efectos; primitivas `tone`, `noiseHit`, `kick`; mezcla con ducking y limitador; todo aritmética pura (determinista) | `media/video/pradera-audio.js:1-16`, `:17` (SFX_TYPES), validación espejo en `src/runner/video.ts:44-45` [V] | Los géneros nuevos se montan sobre las mismas primitivas; el tipo de efecto debe ampliarse en DOS sitios (audio.js y video.ts). |
| La voz entrega duraciones por línea; `voiceTimeline` arma marcas `{at,dur,voz}`; `texto-cinetico` reparte palabras por peso de letras | `src/runner/video.ts:133`, `escenas/texto-cinetico.html` (layout, `weights`) [V] | Los subtítulos sincronizados ya existen para frases; se extraen a una librería común. |
| Tarjeta `video` y contrato del agente describen las 4 escenas a mano | `src/catalog.ts:224-225`, `src/agent/contract.ts:62-64` [V] | Hay que generarlos desde un `catalogo.json` para no mantener tres listas. |
| Peso del vsix: 13 MB comprimido (29,9 MB descomprimido); lo grande es `dist/extension.js` 11,3 MB, wasm de OCR, modelos GLB; el motor de video pesa ~190 KB JS | `unzip -l pradera-0.13.0.vsix` [V] | Un paquete de ~12 fuentes subconjuntadas + miniaturas cabe en +1–2 MB (≈ +10 %). Medir al empaquetar. |
| Referentes del mercado: HyperFrames (HTML+GSAP, Apache-2.0, ~450 bloques: transiciones, titulares, texto cinético, subtítulos, gráficos, mapas, 3D, cámara; plantillas "Bold Poster", "Cobalt Grid", "Biennale Yellow"…), Remotion (React; licencia propia, "company license en algunos casos"), Motion Canvas (MIT, generadores TS, vector explicativo con voz en off), Manim (Python, matemático) | https://github.com/heygen-com/hyperframes [V], https://github.com/remotion-dev/remotion [V], https://github.com/motion-canvas/motion-canvas [V], https://github.com/ManimCommunity/manim [H: no abierto hoy] | HyperFrames valida el modelo "escena = HTML sin build + línea de tiempo seekable + catálogo de bloques instalables". Pradera ya tiene el 70 % de ese modelo; lo que falta es el CATÁLOGO y la capa de formato/estilo. No se usa su código (necesitan FFmpeg y Node 22; Pradera es sin ffmpeg). |

Lo que dicen las fuentes sobre qué rinde hoy (todas son blogs de agencias/herramientas, no mediciones de plataforma: tratar como orientación **[H]**): subtítulos/texto en pantalla porque la mayoría mira sin sonido; 9:16 por defecto; gancho en los primeros 2–3 s; para LinkedIn 4:5 o 1:1 con subtítulos incrustados, y una fuente reporta que los carruseles superan al video en engagement (contradicho por otras; probar ambos). Fuentes: https://ltx.studio/blog/short-form-video · https://opus.pro/blog/short-form-video-trends-reshaping-creator-marketing-2026 · https://www.opus.pro/blog/linkedin-video-caption-subtitle-best-practices · https://www.visla.us/blog/guides/linkedin-video-in-2026-whats-working-and-how-to-make-it/ · https://autoae.online/blog/how-coding-agents-make-videos-2026 (consultadas 2026-11-16).

---

## 1. Catálogo de 34 estilos

Leyenda de campos: **Qué es** · **Sirve para** · **Ref** (referencias; ✔ = abierta hoy; el resto son referencias de género, no abiertas: usarlas solo como inspiración de look, jamás como fuente de arte) · **Cómo** (implementación aquí) · **Params** (los que expone la tarjeta) · **Audio** · **Costo** (bajo = ≤1 día; medio = 2–4 días; alto = >1 semana, estimado) · **Riesgos**.

Convención: cada estilo es una **piel** (paleta, tipos, textura, movimiento, audio) más sus **formatos nativos**; en §2 se separan para poder combinar cualquier formato con cualquier piel compatible.

### Familia T — Tipografía cinética

**T1. Subtítulo viral palabra a palabra**
Qué es: una a tres palabras grandes a la vez, la palabra en curso resaltada con caja o color, cambia al ritmo de la voz. · Sirve para: narración de noticias, tips, clips con voz. · Ref: bloques "kinetic type/captions" de HyperFrames ✔ (https://github.com/heygen-com/hyperframes). · Cómo: extraer de `texto-cinetico` el reparto por peso de letras a `PV.captions.timeline()`; render con fuente pesada (Anton) y contorno/sombra dura; entrada `pop` por palabra. · Params: `texto`, `palabrasPorGrupo` (1–3), `resalte` (caja|color|subrayado), `posicion` (centro|tercio-inferior-seguro), `mayusculas`. · Audio: voz + `pop` suave por palabra, música lo-fi o corporativa muy baja. · Costo: bajo. · Riesgos: sincronía con voz sintética de Windows es proporcional (no por palabra real); error típico ±0,15 s **[H]**.

**T2. Bloque grande (el actual `texto-cinetico`)**
Qué es: una frase entera por pantalla, palabra clave resaltada. · Sirve para: ganchos, consejos, anuncios. · Cómo: migrar la escena existente a formato `titular`/`frase` con piel. · Params: `lineas`, `colores`, `firma`, `mayusculas`. · Audio: `whoosh` por frase, `pop` por palabra. · Costo: bajo (ya existe). · Riesgos: ninguno nuevo; extraerla sin romper `scripts/render-narrado.mjs`.

**T3. Máquina de escribir**
Qué es: texto que se teclea carácter a carácter con cursor y errores corregidos. · Sirve para: confesiones, "pregunta → respuesta", frases de impacto lentas. · Cómo: ya hay tipeo en `terminal.html`; generalizar a `PV.anim.typewriter(texto, t, cps, {semilla, erroresPorCada})` (errores determinados por `hash2`). · Params: `texto`, `cps`, `cursor` (barra|bloque), `fuente` (mono|serif). · Audio: sonido `type` (clic de tecla, tono variable por semilla). · Costo: bajo. · Riesgos: cursor parpadeante debe depender de `t`, no de CSS.

### Familia D — Datos

**D4. Dato grande (existe)**
Número que cuenta hasta su valor + barras + titular. · Sirve para: KPIs, "subió X %". · Cómo: migrar `dato-grande.html` a formato `dato`. · Params: `titular`, `valor`, `unidad`, `prefijo`, `decimales`, `serie`, `etiqueta`, `pie`. · Audio: `tick` del contador, `hit` al llegar. · Costo: bajo. · Riesgos: aspecto 1:1 exige reflujo.

**D5. Gráfico animado (barras, línea, dona)**
Qué es: un gráfico que se dibuja (barras crecen, línea se traza, dona se llena) con 1 mensaje. · Sirve para: tendencias, composición, reportes. · Ref: bloque `data-chart` de HyperFrames ✔. · Cómo: `PV.chart.{bars,line,donut}(g, datos, t, opts)` en canvas; trazo con `setLineDash` proporcional a `t`; ejes mínimos. · Params: `tipo`, `datos[{etiqueta,valor}]`, `resaltar`, `unidad`, `titulo`, `fuente`. · Audio: `tick` por barra, `rise`+`hit` al resaltado. · Costo: medio. · Riesgos: etiquetas largas en vertical; límite de 8 series.

**D6. Carrera de barras y ranking**
Qué es: barras horizontales que se reordenan en el tiempo, o top-N que aparece de abajo hacia arriba. · Sirve para: rankings, evolución, "los 5 que…". · Cómo: interpolación de posición con `ease.inOut` entre cuadros-clave de datos; ordenar por valor en cada `t` (función pura). · Params: `periodos[{etiqueta, valores{}}]`, `topN`, `formato` (carrera|ranking), `duracionPorPeriodo`. · Audio: `tick` al cambiar de puesto, `hit` al ganador. · Costo: medio. · Riesgos: parpadeo de orden si hay empates (desempate por nombre).

**D7. Antes / después**
Qué es: dos estados con divisor deslizante o corte, mismo dato en dos momentos. · Sirve para: anuncios, resultados, comparativas. · Cómo: dos dibujos en el mismo lienzo con `clip` por posición del divisor (animado con `ease`); imágenes solo del usuario o su conexión de imágenes. · Params: `antes{titulo, imagen?|valor}`, `despues{…}`, `divisor` (deslizar|corte|fundido), `etiquetas`. · Audio: `whoosh` + `hit` en el revelado. · Costo: bajo-medio. · Riesgos: sin imagen del usuario, usar valores/tarjetas (no inventar fotos).

### Familia E — Explicativo

**E8. Pizarra dibujada a mano**
Qué es: trazos que se dibujan solos sobre fondo claro (garabato, flechas, subrayados, cajas). · Sirve para: explicar procesos, "cómo funciona". · Ref: whiteboard/doodle (género; no abierto). · Cómo: trazos como polilíneas con jitter determinista (`noise2`) y revelado por longitud acumulada; fuente manuscrita Caveat (OFL [V]); sin mano ni personajes. · Params: `pasos[{tipo: texto|flecha|caja|subrayado|icono, datos, at}]`, `grosor`, `tinta`. · Audio: sonido `marker` (ruido filtrado) y música ambiente/lo-fi. · Costo: medio. · Riesgos: trazar texto con apariencia manuscrita real exige glifos como contornos; alternativa: texto revelado con máscara de barrido (`clip`) — mucho más barato, resultado "texto que se escribe".

**E9. Diagrama que se arma**
Qué es: nodos y flechas que aparecen en secuencia, con foco que viaja. · Sirve para: arquitectura, flujos, procesos de negocio (calza con los flujos de Pradera). · Ref: Motion Canvas ✔ (https://github.com/motion-canvas/motion-canvas). · Cómo: layout automático simple (columnas/filas) a partir de `nodos` y `enlaces`; flechas con `setLineDash`; foco con pulso. · Params: `nodos[{id, texto, icono?}]`, `enlaces[[a,b]]`, `orden`, `layout` (fila|columna|rejilla). · Audio: `pop` por nodo, `tick` por flecha. · Costo: medio. · Riesgos: layout en vertical con >6 nodos; limitar y partir en escenas.

**E10. Matemático (tipo Manim)**
Qué es: ejes, curvas, fórmulas que se transforman, fondo oscuro, énfasis en color. · Sirve para: ciencia, finanzas (curvas de interés), educación. · Ref: Manim (https://github.com/ManimCommunity/manim, no abierto hoy). · Cómo: `PV.plot` con función dada como expresión simple (parser propio restringido, SIN `eval`), fórmulas como texto con fuente serif; sin LaTeX. · Params: `funciones[]`, `rango`, `puntos`, `anotaciones`. · Audio: ambiente + `tick`. · Costo: medio-alto. · Riesgos: sin LaTeX la tipografía matemática es pobre; limitarse a fórmulas lineales; parser de expresiones = superficie de seguridad (lista blanca de funciones).

**E11. Isométrico**
Qué es: bloques/edificios/pilas en proyección isométrica que se construyen. · Sirve para: "cómo se construye", logística, capas de un sistema. · Ref: https://en.wikipedia.org/wiki/Isometric_video_game_graphics (género). · Cómo: caras de cubos con 3 tonos por paleta; construcción por `t`; todo en 2D canvas. · Params: `bloques[{x,y,z,color,texto}]`, `orden`, `rotacion`. · Audio: `pop` por bloque, `hit` al terminar. · Costo: medio. · Riesgos: orden de pintado (painter's algorithm) con muchos bloques.

### Familia N — Noticia y redes

**N12. Titular con cinta**
Qué es: franja de "última hora"/etiqueta, titular grande, cinta inferior de datos que se desplaza. · Sirve para: noticias, alertas del negocio. · Cómo: cinta con desplazamiento = función de `t`; etiqueta propia (sin logos de canales). · Params: `etiqueta`, `titular`, `bajada`, `cinta[]`, `fuente`, `fecha`. · Audio: `hit` de entrada, `rise` previo, ambiente tenso suave. · Costo: bajo. · Riesgos: parecerse a un canal real; paleta propia y sin marcas.

**N13. Cita destacada**
Qué es: comillas enormes, frase, autor/cargo, fondo sobrio. · Sirve para: LinkedIn, frases, testimonios. · Cómo: `PV.text.wrap` + comillas dibujadas; revelado por líneas. · Params: `cita`, `autor`, `cargo`, `acento`. · Audio: pad suave. · Costo: bajo. · Riesgos: citas largas; tope de ~140 caracteres por escena.

**N14. Carrusel de puntos y tarjeta de publicación simulada**
Qué es: tarjetas deslizantes (1 punto por tarjeta, numeradas) y una "publicación" genérica (avatar circular de iniciales, nombre, texto, contadores) — SIN copiar la interfaz de ninguna red. · Sirve para: LinkedIn, listas ("5 errores…"), prueba social. · Cómo: tarjetas como rectángulos redondeados con paginación propia; "publicación" = layout propio, no imitación (sin iconos de "me gusta" de marcas). · Params: `puntos[{titulo, texto}]`, `numerar`, `avance` (deslizar|apilar), `autor{nombre, iniciales}`. · Audio: `swipe` por tarjeta. · Costo: bajo-medio. · Riesgos: tentación de imitar interfaces: política = forma propia, sin logos ni iconografía de marca.

### Familia P — Producto y precio

**P15. Ficha y catálogo de producto**
Qué es: producto (imagen del usuario o placeholder tipográfico), nombre, 3 atributos, precio, y variante en rejilla/deslizar para varios productos. · Sirve para: tiendas, MiApp-style, catálogos. · Cómo: marco con sombra, precio con `T.number` (formato chileno), insignia "Nuevo/-20 %". · Params: `productos[{nombre, precio, precioAntes?, imagen?, atributos[]}]`, `moneda` (CLP), `modo` (ficha|catalogo). · Audio: `pop`, `ka-ching` sintético en el precio. · Costo: medio. · Riesgos: sin imagen queda pobre; ofrecer plano de color + inicial. Ver §6 (precio total y vigencia).

**P16. Oferta con precio y cuenta regresiva**
Qué es: precio tachado → precio nuevo con golpe, % de descuento, contador que baja y "hasta [fecha]". · Sirve para: anuncios de oferta. · Cómo: contador = función de `t` y `datos.hasta` (la duración restante se muestra como valor FIJO calculado al generar el guion, no con el reloj real: determinismo). · Params: `producto`, `precioAntes`, `precioAhora`, `descuento`, `hasta`, `condiciones`, `cta`. · Audio: percusión de anuncio, `tick` del contador, `hit` en el precio. · Costo: medio. · Riesgos: la cuenta regresiva es dibujada, no "en vivo" (aclararlo); legalidad de oferta (§6).

### Familia C — Código

**C17. Terminal (existe)** — ver `skills/video.md`. Params: `lineas`, `titulo`, `prompt`. Audio: `type`, `tick`. Costo: bajo (migrar a piel + formato `codigo`). Riesgos: texto mínimo 40 px.

**C18. Editor con tipeo y diff**
Qué es: ventana de editor con resaltado de sintaxis, el código se teclea; modo diff con líneas rojas/verdes que entran/salen. · Sirve para: tutoriales, changelogs, "antes/después de código". · Ref: género Fireship/code-explainer (no abierto). · Cómo: resaltado mínimo por regex por lenguaje (JS/TS/Python/JSON/SQL) con paleta de tokens; números de línea; `PV.anim.typewriter`. · Params: `lenguaje`, `codigo`, `modo` (tipeo|diff), `lineasResaltadas`. · Audio: `type`, `hit` en el éxito. · Costo: medio. · Riesgos: ancho de línea en 9:16 (máx. ~28 caracteres a 40 px mono): partir líneas largas.

### Familia R — Retro y texturas

**R19. Pixel-art (existe `camara-pixel`)** — cámara virtual sobre escena pixel (ya con paletas del tema). Costo: bajo (ya existe). Se enlaza con la piel `pixel` para titulares y datos (tipografía 5x7 propia ya hecha en el lote 0.13.0 de UI, reutilizable aquí [V: docs/estilos-diseno.md §Lote 0.13.0]).

**R20. VHS / CRT**
Qué es: scanlines, aberración cromática, ruido, tracking, fecha tipo "REC". · Sirve para: nostalgia, found-footage, tecnología retro. · Ref: https://en.wikipedia.org/wiki/VHS (género). · Cómo: post sobre el canvas final: scanlines con patrón precalculado, ruido = tile + desplazamiento por `hash2(frame)`, aberración por 3 dibujos con `globalCompositeOperation:"lighter"` y canales aislados (costoso en 2D; en WebGL es una pasada). · Params: `intensidad`, `aberracion`, `ruido`, `timestamp`. · Audio: chasquido VHS, hum, música synthwave/lo-fi. · Costo: medio (2D) / bajo (WebGL). · Riesgos: la aberración en 2D triplica el costo por cuadro **[H]**; WebGL headless sin GPU puede requerir el flag `--enable-unsafe-swiftshader` en Chrome recientes **[H: probar]**.

**R21. Periódico**
Qué es: papel crema con grano, columnas, tipografía serif, titulares en negro, fotos en semitono. · Sirve para: noticias "de época", opinión, efemérides. · Cómo: textura de papel = tile de `fbm` precalculado; columnas con `wrap`; semitono (R24). · Params: `cabecera`, `titular`, `bajada`, `columnas`, `fecha`. · Audio: ambiente, máquina de escribir/prensa sintetizada. · Costo: medio. · Riesgos: densidad de texto: en vertical se lee mal; usar 1 columna y tipos grandes.

**R22. Collage de papel**
Qué es: recortes con borde irregular y sombra, cintas, rotaciones, movimiento a saltos (stop-motion a 8–12 fps). · Sirve para: marca cálida, moda, cultura. · Cómo: recortes = formas con borde `noise2`; "stop-motion" cuantizando `t` a 12 fps (`t = floor(t*12)/12`); sombra dura. · Params: `elementos[{texto|imagen, rotacion, color}]`, `fps_movimiento`. · Audio: `paper` (ruido filtrado), percusión ligera. · Costo: medio. · Riesgos: arte real de collage necesita imágenes del usuario; con formas y texto queda "cartulina".

**R23. Risografía**
Qué es: 2–3 tintas planas con desalineación (registro), grano y texturas de tinta; paletas como rosa/azul/amarillo. · Sirve para: cultura, eventos, editorial indie. · Ref: https://en.wikipedia.org/wiki/Risograph (género). · Cómo: capas de color con `multiply`, desplazamiento de registro `hash2`, grano por tile; trama aleatoria. · Params: `tintas[2..3]`, `registro` (px), `grano`. · Audio: lo-fi/ambiente, `paper`. · Costo: medio. · Riesgos: `multiply` sobre fondos oscuros no se ve; fondos claros obligatorios.

**R24. Semitono cómic**
Qué es: puntos de trama, globos, viñetas que saltan, onomatopeyas. · Sirve para: humor, énfasis, juventud. · Ref: https://en.wikipedia.org/wiki/Halftone (técnica). · Cómo: trama = rejilla de círculos con radio por luminancia (calculado una vez como textura cuando el fondo es degradado estático); viñetas con `clip`; fuente Bangers (OFL [V]). · Params: `vinetas[{texto, onomatopeya}]`, `trama` (tamaño). · Audio: `hit` cómico, percusión de anuncio. · Costo: alto (composición). · Riesgos: mucha composición manual; solo con plantillas cerradas.

### Familia M — Moderno

**M25. Bento**
Mosaico de tarjetas redondeadas con un dato o mensaje cada una, entradas en cascada. · Sirve para: lanzamiento, resumen de beneficios. · Cómo: rejilla con áreas (2x2, 2x3), reutiliza contador y barras de D4. · Params: `tarjetas[{tipo: dato|texto|icono, contenido, span}]`, `rejilla`. · Audio: `pop` en cascada, música corporativa. · Costo: medio. · Riesgos: layout según cantidad: limitar 4–6.

**M26. Vidrio sobre degradado mesh**
Tarjetas translúcidas con borde luminoso sobre manchas de color que flotan. · Sirve para: tecnología, SaaS, premium. · Cómo: fondo de blobs = gradientes radiales con posición `sin(t)`; el "vidrio" = tarjeta con relleno translúcido + borde claro + fondo borroso PRECALCULADO una sola vez (si el fondo es estático) o aproximado por 2 gradientes (blur por cuadro es lento **[H]**). · Params: `colores[3..4]`, `tarjetas`, `blur` (bajo|medio). · Audio: pad ambiente, `chime` suave. · Costo: medio. · Riesgos: `ctx.filter="blur()"` por cuadro puede costar 10x **[H: medir]**; usar fondo estático desenfocado + movimiento solo de tarjetas.

**M27. Neobrutalista**
Cajas con borde negro grueso, sombra dura desplazada, colores planos saturados, texto enorme. · Sirve para: anuncios llamativos, jóvenes, startups. · Cómo: piel de borde/sombra sobre cualquier formato; rectángulos y texto, cero efectos caros. · Params: `paleta` (amarillo|rosa|verde|azul), `grosor`, `sombra`. · Audio: percusión de anuncio, `pop` seco. · Costo: bajo. · Riesgos: contraste del texto sobre colores planos (verificar ≥4,5:1).

**M28. Suizo (poster tipográfico)**
Rejilla, tipografía grotesca grande, alineación a la izquierda, rojo/negro/blanco, números como protagonistas. · Sirve para: marca seria, datos, cultura. · Ref: https://en.wikipedia.org/wiki/International_Typographic_Style (género); plantillas tipo "Bold Poster/Cobalt Grid" de HyperFrames ✔. · Cómo: piel con fuente Space Grotesk, rejilla de 12 columnas, líneas finas, movimiento minimalista (entradas por máscara). · Params: `acento`, `rejilla` (mostrar|ocultar), `alineacion`. · Audio: minimal electrónico/ambiente. · Costo: bajo. · Riesgos: parece "frío": mitigarlo con ritmo.

**M29. Editorial minimal**
Fondo hueso, serif de contraste (Instrument Serif), mucho espacio, subrayados finos. · Sirve para: LinkedIn, opinión, marca premium. · Cómo: piel de tipos + espacios; entradas de fundido y deslizamiento corto. · Params: `acento`, `tamanoTitulo`, `firma`. · Audio: lo-fi suave/ambiente. · Costo: bajo. · Riesgos: poco "stopping power" en feed móvil: compensar con gancho fuerte.

**M30. Neón**
Texto y líneas luminosas sobre fondo oscuro, resplandor, grid perspectiva opcional. · Sirve para: tecnología, nocturno, gaming, eventos. · Cómo: resplandor = doble pasada (texto con `shadowBlur` alto + texto nítido); `shadowBlur` es determinista pero lento con áreas grandes **[H]**; hay paleta `neon-nocturno` ya en `media/themes/` [V]. · Params: `colorNeon`, `grid`, `parpadeo` (función de `t`). · Audio: synthwave, `rise`. · Costo: bajo-medio. · Riesgos: contraste y fatiga; limitar parpadeo (accesibilidad: <3 destellos/s).

### Familia 3D — 3D ligero

**3D31. Tarjetas en perspectiva (y three.js simple como fase 2)**
Qué es: tarjetas con rotación 3D (flip, carrusel, escalera) y profundidad suave. · Sirve para: lanzamiento, features, transiciones. · Cómo fase 1: transformación proyectiva en 2D (`ctx.transform` + escala vertical para simular flip; sin textura perspectiva real). Fase 2: three.js dentro del lienzo WebGL (cuadro determinista: `renderer.render()` por `t`). · Params: `tarjetas`, `movimiento` (flip|carrusel|escalera), `profundidad`. · Audio: `whoosh`, `hit`. · Costo: medio (2D) / alto (three.js). · Riesgos: three.js pesa (~600 KB min) y requiere WebGL headless **[H: probar SwiftShader]**; el flip 2D se ve plano pero basta.

### Familia N2 — Narrativo

**N32. Mascota propia que presenta**
Qué es: un personaje simple dibujado por código (formas) que entra, señala y reacciona; solo originales (el repo ya tiene perrito/gata/robot propios en GLB; para 2D: figuras geométricas con ojos y boca animados). · Sirve para: marca cercana, tutoriales. · Cómo: rig 2D mínimo (cuerpo, ojos, boca por fonemas aproximados con la energía de la voz); parámetro `emocion`. · Params: `personaje` (robot|gato|blob), `emocion`, `texto`. · Audio: voz + `pop`. · Costo: alto. · Riesgos: sin diseñador se ve infantil; lip-sync por energía de audio exige pasar la envolvente (la mezcla ya calcula `envelope` cada 0,25 s [V], insuficiente para boca: bajar a 1/30 s).

**N33. Mapa con recorrido**
Qué es: mapa estilizado con ruta que se traza y puntos con etiqueta. · Sirve para: turismo , logística, recorridos. · Cómo: sin teselas (no hay red ni mapas de terceros): contornos propios simplificados (GeoJSON del usuario o puntos/líneas abstractos); ruta con `setLineDash`. · Params: `puntos[{nombre, x, y}]`, `ruta`, `fondo` (rejilla|relieve). · Audio: ambiente, `tick` por parada. · Costo: medio. · Riesgos: sin cartografía el mapa es abstracto; con GeoJSON del usuario (licencia suya) mejora. Datos de países/regiones: usar Natural Earth (dominio público, **[H] no verificado hoy**).

**N34. Línea de tiempo y cuenta regresiva**
Qué es: eje con hitos que aparecen; o un contador grande que baja a cero con efectos. · Sirve para: historia, hitos, lanzamientos, eventos. · Cómo: eje horizontal/vertical con cámara que se desplaza (`ease.inOut`); contador con dígitos que "ruedan". · Params: `hitos[{fecha, titulo}]`, `orientacion`; `desde`, `hasta`, `etiqueta`. · Audio: `tick`, `rise`, `hit` en cero. · Costo: bajo. · Riesgos: ninguno.

---

## 2. Arquitectura: estilo ≠ formato ≠ guion

### 2.1 Tres ejes, una sola escena-reproductor

| Eje | Qué contiene | Dónde vive | Quién lo escribe |
|---|---|---|---|
| **Estilo (piel)** | paleta, roles de tipografía, texturas/post (grano, scanlines, semitono, vidrio), curvas de movimiento por defecto, transición por defecto, kit de sonido y género musical, decorado | `media/video/estilos/<id>.json` (datos, no código) | diseñador; un estilo nuevo = un JSON (+ código solo si trae una textura nueva) |
| **Formato** | estructura de una escena: titular, dato, lista, cita, comparativa, código, oferta, antes-después, testimonio, cuenta regresiva… Dibuja usando `S.*` (tokens del estilo), nunca colores/fuentes literales | `media/video/formatos/<id>.js` (módulo que se registra) | desarrollo; un formato nuevo sirve a TODOS los estilos compatibles |
| **Guion** | lista de escenas `{formato, duración, datos, transición}` + estilo + aspecto + audio; lo escribe la IA | JSON en `params.guion` de la tarjeta `video` | agente de chat / usuario |

Un solo HTML reproductor `media/video/escenas/guion.html` lee el guion y compone el video. Las 4 escenas actuales no se tocan (siguen en `VIDEO_SCENES`); se migran a formatos+pieles progresivamente (T2, D4, C17, R19).

Compatibilidad estilo×formato: cada estilo lista `formatos: [...]` o `"*"`; cada formato declara `requiere: {texturas?: [...], ancho?: ...}`. El catálogo valida y avisa ("el estilo `periodico` no soporta `codigo`: se usa `suizo`"). Con ~14 pieles y ~24 formatos hay ≈ 330 combinaciones útiles con ~38 archivos, no 330.

### 2.2 Pieles (estilos) y formatos propuestos

Pieles (14): `bloque-viral`, `neobrutalista`, `suizo`, `editorial`, `neon`, `vidrio-mesh`, `bento`, `pixel`, `terminal`, `vhs-crt`, `periodico`, `papel-collage`, `risografia`, `comic-semitono` (+ `pizarra`, `isometrico` como pieles con formato propio).
Formatos (24): `titular`, `frase`, `dato`, `grafico`, `ranking`, `antes-despues`, `lista`, `cita`, `carrusel`, `publicacion`, `ficha-producto`, `catalogo`, `oferta`, `cuenta-regresiva`, `testimonio`, `gancho`, `problema-solucion`, `beneficios`, `lanzamiento`, `cta`, `codigo`, `diagrama`, `linea-tiempo`, `mapa`.

### 2.3 Tipos (propuestos)

```ts
// src/runner/guion.ts  (nuevo)
export type Aspecto = "9:16" | "1:1" | "4:5" | "16:9";
export type Red = "reels" | "tiktok" | "shorts" | "linkedin" | "generico";
export interface Anim { tipo: string; dur?: number; retraso?: number; ease?: string; dir?: "arriba"|"abajo"|"izq"|"der"; params?: Record<string, number|string>; }
export interface Transicion { tipo: string; dur?: number; ease?: string; dir?: string; semilla?: number }
export interface Escena {
  formato: string;                    // id de formato registrado
  datos: Record<string, unknown>;     // validados contra el esquema del formato
  dur?: number | "auto";              // "auto" = duración de la voz + respiro, o la mínima del formato
  estilo?: string;                    // sobreescribe el estilo del guion para esta escena
  entrada?: Anim; salida?: Anim;      // si faltan, manda el estilo
  transicion?: Transicion;            // hacia la escena siguiente
  voz?: string;                       // texto a narrar (se sintetiza antes del render)
  alBeat?: boolean;                   // ajustar la duración para que el corte caiga en un pulso
}
export interface Guion {
  version: 1; titulo?: string; aspecto: Aspecto; estilo: string; red?: Red; fps?: 24|30|60;
  escenas: Escena[];                  // 1..24; suma ≤ 120 s
  subtitulos?: { modo: "palabra" | "frase" | "off"; posicion?: "seguro-inferior" | "centro"; sidecar?: "srt" };
  audio?: {
    musica?: { genero: string; energia?: "baja"|"media"|"alta"; bpm?: number; tono?: number; semilla?: number; ganancia?: number } | { archivo: string; ganancia?: number };
    sfx?: "auto" | "off" | string;    // "auto" = kit del estilo; o id de kit
    voz?: { voz?: string; velocidad?: number } | false;
  };
  marca?: { firma?: string; logo?: string };   // logo = ruta de archivo DEL USUARIO
}
export interface FormatoDef {          // lo que registra cada media/video/formatos/<id>.js
  id: string; nombre: string; usos: Uso[]; redes: Red[];
  esquema: object;                     // JSON Schema de `datos` (con límites: máx. caracteres, máx. ítems)
  durMin: number; durTipica: number;   // para dur:"auto"
  ejemplo: Record<string, unknown>;    // datos de muestra (sirve de miniatura y de prompt a la IA)
  layout(ctx: Ctx, datos: unknown, S: EstiloAPI, L: Layout): Escenario;   // devuelve frame(t) y eventos de sonido
}
export type Uso = "anuncio" | "noticia" | "dato" | "explicativo" | "codigo" | "producto" | "narrativo" | "marca";
export interface Layout { W: number; H: number; u: number; aspecto: Aspecto; seguro: { x: number; y: number; w: number; h: number }; centro: { x: number; y: number }; }
```

`frame(t)` de cada formato es una función pura de `t` (sin estado entre cuadros), como exige el contrato. Un `Escenario` devuelve además `eventos: [{at, tipo, gain}]` que alimentan `window.pradera.audio()` automáticamente (cada animación declara el efecto que dispara; el kit del estilo lo traduce a sonido concreto).

### 2.4 Estilo como datos (JSON)

```jsonc
{
  "id": "neobrutalista", "nombre": "Neobrutalista", "usos": ["anuncio","marca","dato"],
  "paleta": { "fondo": "#fff3b0", "texto": "#111", "acento": "#ff4d6d", "tenue": "#ffd166", "borde": "#111" },
  "fuentes": { "display": "Archivo Black", "sans": "Space Grotesk", "mono": "Space Mono" },   // familias empaquetadas
  "textura": [ { "tipo": "grano", "cantidad": 0.04 } ],
  "caja": { "borde": 8, "radio": 0, "sombra": { "dx": 14, "dy": 14, "color": "#111" } },
  "movimiento": { "energia": "alta", "entrada": "pop", "salida": "corte", "ease": "outBack", "stagger": 0.06 },
  "transicion": { "tipo": "deslizar", "dur": 0.28 },
  "audio": { "genero": "percusion-anuncio", "kit": "seco" },
  "formatos": "*", "aspectos": ["9:16","1:1","4:5","16:9"]
}
```
Relación con el tema de Pradera (`media/themes/*.json`, bloque `video`): el tema sigue dando `colores` por defecto cuando el guion NO fija `estilo`; con `estilo` explícito, manda el estilo (el tema solo rellena huecos). Así no se rompe `withThemeColors` (`src/theme.ts:544`).

### 2.5 Biblioteca común (módulos nuevos, JS plano inyectado como `pradera-video.js`)

| Archivo (nuevo) | Contenido |
|---|---|
| `media/video/pradera-anim.js` | curvas (`outBack` ya existe; añadir `spring(t, zeta, omega)` analítico, `elastic`, `outBounce`, `steps`), `PV.anim.{entrada,salida,enfasis}` (§4), partidores de texto (`byChar`, `byWord`, `byLine` con layout cacheado), `typewriter`. Todo función pura de `t`. |
| (diseño original: un `pradera-fx.js`; hoy vive en `pradera-anim.js` y `pradera-estilos.js`) | texturas y post en canvas 2D: `grain(g,t,{semilla,cantidad})` (tile 256² generado una vez; se desplaza por `hash2(cuadro)`), `vignette`, `scanlines`, `halftone(g, rect, {tam, angulo, fn})`, `paper(g)`, `blobs(g,t)`, `glow(g, fn)`, `rgbSplit(g, px)`, `duotone`. Con interfaz opcional WebGL (`PV.gl`) tras probar SwiftShader. |
| (diseño original: un `pradera-trans.js`; hoy vive en `pradera-anim.js` y `pradera-estilos.js`) | transiciones entre dos escenas (§4.4): dibuja A y B en dos lienzos fuera de pantalla y compone con máscara/desplazamiento según `p = span(t, t0, t0+dur)`. |
| `media/video/pradera-estilos.js` | carga de estilos, `S.*` (tokens: `S.color("acento")`, `S.font("display", px)`, `S.caja(g, rect, o)`, `S.texto(g, str, x, y, o)`); registro de fuentes (`FontFace`). |
| `media/video/pradera-formatos.js` + `formatos/*.js` | registro y validación; un archivo por formato. |
| `media/video/pradera-layout.js` | `PV.layout(aspecto, red)` → `{W,H,u,seguro,...}`, zonas seguras (§2.6), `fit/wrap` respetando `seguro`. |
| `media/video/pradera-capt.js` | subtítulos (§2.7). |
| `media/video/escenas/guion.html` | reproductor: valida, calcula línea de tiempo (`dur`, `alBeat`, transiciones), `frame(t)` elige escena(s) activas, dibuja, aplica post del estilo y subtítulos; `audio()` reúne eventos. |
| `media/video/estilos/*.json`, `media/fonts/*.woff2`, `media/video/catalogo.json` (generado) | datos. |

Inyección: `video.ts` hoy inyecta `pradera-video.js` con `evaluateOnNewDocument` (`video.ts:375`) y solo permite ese archivo por petición (`:359`). Cambio: leer la lista `[video, anim, fx, trans, layout, capt, estilos, formatos + formatos/*.js]` y concatenar en una sola inyección (los .js salen por `read()`, no por `<script src>`), así la lista permitida de peticiones no crece (seguridad intacta).

### 2.6 Relaciones de aspecto y zonas seguras

Tamaños: 9:16 = 1080x1920; 4:5 = 1080x1350; 1:1 = 1080x1080; 16:9 = 1920x1080. El motor ya soporta cualquier tamaño ≤4096 (`video.ts:314-320`), así que el cambio es del lado de las escenas: nada de `H*0.47` literales; todo sale de `L.seguro` y `L.centro`.

Zonas seguras (texto crítico). Las cifras de terceros discrepan (no hay guía oficial para publicaciones orgánicas **[H]**: Reels sup. 150–280 / inf. 280–300; TikTok sup. 100, inf. 250, der. 100; Shorts inf. 180–340; el feed recorta un Reel 9:16 a su franja central 4:5 en una fuente). Propuesta conservadora = unión, ajustable por red:

| Perfil | Lienzo | Superior | Inferior | Izq. | Der. | Notas |
|---|---|---|---|---|---|---|
| `universal-9x16` (por defecto) | 1080x1920 | 285 | 340 | 64 | 120 | área útil 896x1295; coincide con la franja 4:5 del feed (y 285–1635) |
| `tiktok` | 1080x1920 | 140 | 300 | 64 | 130 | botones laterales; descripción abajo |
| `reels` | 1080x1920 | 250 | 300 | 64 | 100 | |
| `shorts` | 1080x1920 | 140 | 340 | 64 | 120 | mayor interfaz inferior |
| `linkedin-4x5` / `1x1` | 1080x1350 / 1080x1080 | 64 | 120 | 64 | 64 | barra de controles inferior; subtítulos incrustados **dentro** del área |
| `16x9` | 1920x1080 | 54 | 80 | 96 | 96 | zona de título seguro |

Regla: lo decorativo (fondo, texturas) ocupa todo el lienzo; lo informativo (texto, precios, CTA) solo dentro de `seguro`. Prueba automática (§9) detecta píxeles de texto fuera de zona.
Nota: el skill actual usa "8 % arriba / 15 % abajo" (`skills/video.md`, reglas de teléfono) = 154/288 px: más permisivo que `universal`; se endurece al migrar.

### 2.7 Subtítulos sincronizados con la voz

1. El texto de cada escena (`escena.voz`) se parte en frases ≤7 palabras (`PV.captions.partir`).
2. `synthesizeVoice` por líneas (ya existe) devuelve duraciones; `voiceTimeline` da `{at, dur, voz}`.
3. Dentro de cada frase, la palabra `i` entra en `voz * w0_i` con `w0` = fracción acumulada de pesos (letras + 2 por puntuación): exactamente el algoritmo de `texto-cinetico` (hoy embebido en la escena), movido a `PV.captions.timeline(frase, voz)`.
4. Modos: `palabra` (viral, 1–3 palabras), `frase` (línea completa), `karaoke` (frase con la palabra activa resaltada).
5. Opcional: sidecar `.srt` generado en Node desde las mismas marcas (útil para LinkedIn y accesibilidad; no depende del render).
6. Límite honesto **[H]**: sin marcas de palabra reales del motor TTS el error es ±0,15 s; si una conexión «Voz» en la nube devuelve marcas por palabra, se usan en lugar del reparto proporcional.

### 2.8 Cómo lo describe el agente de chat

El agente emite un guion JSON. Cambios:
- `skills/video.md`: nueva sección «Guion de video» con: elegir `uso` → elegir `estilo`/`formato` desde `catalogo.json` (tabla de id + uso + una línea, inyectada), límites por formato (p. ej. `titular` ≤ 8 palabras, `lista` ≤ 5 ítems de ≤ 7 palabras, `oferta` exige `hasta` y `condiciones`), duración total por red (6/15/30 s), un guion de ejemplo completo.
- `src/agent/contract.ts:62-64`: describir `scene:"guion"` con `params:{guion}`; generado a partir de `catalogo.json` para no mantener texto a mano.
- `src/catalog.ts:224-225`: opción `["guion","Guion con estilo (recomendado)"]`; campos `estilo`, `aspecto`, `red`, `guion` (json), `musica` (género), `subtitulos`.
- `src/runner/guion.ts` `validarGuion()` (el esquema JSON separado del diseño original no existe): devuelve errores accionables y "autocorrecciones" seguras (recorta textos a los límites del formato, ajusta duraciones, reemplaza estilo incompatible) — el LLM falla poco y el video siempre sale legible.
- Flujo de fábrica (en el diseño original `video-guion`; hoy `templates/video-desde-una-idea.flow.json` y afines): `llm` (brief o noticia → guion) → (`voice` por escenas) → `video` guion → `notify`. El prompt incluye el catálogo y el ejemplo del formato elegido.
- De noticia a guion: `titular` (gancho) → `dato`/`lista` (2–3 puntos) → `cita` (opcional) → `cta`; el agente cita la fuente en `fuente` (obligatorio en estilos de noticia).

### 2.9 Cambios concretos por archivo

| Archivo | Cambio |
|---|---|
| `src/runner/video.ts` | `VIDEO_SCENES` += `"guion"` (línea 40); opciones `aspect?: Aspecto`, `fonts?: string[]`; `width/height` desde `aspect` si faltan; leer woff2 y pasarlos en base64 en trozos (copiar el patrón de audio, `:383-388`) y registrar `FontFace` antes de `R.init`; inyectar la lista de libs; `SFX_TYPES` ampliado (`:44`). Fallback DOM prohibido para `guion`. |
| `media/video/pradera-render.js` | sin cambios funcionales; opcional: exponer `window.__praderaRender.mode` para fallar si el reproductor cayó al modo DOM. |
| `media/video/pradera-video.js` | `T.register(rol, familiaCss)`; los 4 roles actuales quedan como respaldo; `PV.env()` añade `aspect`, `L` (layout). |
| `media/video/pradera-audio.js` | géneros (§5), `SFX_TYPES` ampliado, `PA.mood` → `PA.genero`; `PA.music()` acepta `{genero, energia, bpm, tono, semilla}`; `PA.beats(spec, seg)` devuelve la grilla de pulsos (para `alBeat`). Envolvente de voz a 1/30 s (para mascota). |
| `src/runner/engine.ts:711` | pasar `aspect`, `guion` y el estilo; `withThemeColors` solo si el guion no trae `estilo`. |
| `src/runner/voice.ts` | modo `escenas`: una síntesis por línea de `escena.voz`; devuelve `{archivos, duraciones}` ya alineados a escenas. |
| `src/catalog.ts:224-225`, `src/agent/contract.ts:62-64`, `skills/video.md` | ver 2.8. |
| `scripts/gen-miniaturas.mjs` (genera también el catálogo) | generan `catalogo.json` y miniaturas (§3). |
| `package.json` | `files`/`.vscodeignore`: incluir `media/video/estilos`, `media/fonts`, `media/video/miniaturas`; excluir `.ttf` y fuentes sin subconjuntar. |

---

## 3. El catálogo como producto (galería dentro de Pradera)

### 3.1 Cómo se ve y se usa

Comando `Pradera: Estilos de video` y botón en la tarjeta `video` abren el «Estudio de video» (panel del webview, sección nueva `webview/videoStudio.ts` **[propuesta: no se leyó el código del webview]**):

1. **Galería**: rejilla de tarjetas 9:16 con miniatura (WebP), nombre, 3 etiquetas de uso, costo de render (bajo/medio/alto) y red recomendada. Filtros (chips): **Uso** (anuncio · noticia · dato · explicativo · código · producto · narrativo · marca), **Red** (Reels · TikTok · Shorts · LinkedIn), **Aspecto** (9:16 · 4:5 · 1:1 · 16:9), **Duración** (6 · 15 · 30 s), **Textura** (limpio · retro · papel · neón), y búsqueda por texto.
2. **Ficha de estilo**: clic abre la vista previa — clip de 3 s renderizado bajo demanda con el motor real a 540x960 (caché por hash de estilo+formato+datos en el almacenamiento global de la extensión). Reproduce el mismo código que el render final (sin sorpresas).
3. **Armar**: elegir `estilo` + `formato` (los compatibles) + `aspecto` + `audio` (género de música con muestra de 8 s sintetizada en el momento, kit de efectos, voz sí/no) → formulario autogenerado desde el esquema del formato con los datos de ejemplo ya rellenos.
4. **Generar**: crea un paso `video` con `scene:"guion"` y el guion, lo ejecuta y muestra el MP4; botón «Pedir al agente que lo escriba» (envía el brief al chat con el catálogo).
5. **Plantillas de anuncio**: pestaña propia (§6) con 8 guiones completos editables.

### 3.2 De dónde salen las miniaturas

- **Build** (`npm run catalogo`): `scripts/gen-miniaturas.mjs` renderiza, para cada estilo, su formato nativo con `ejemplo` y **un solo cuadro** en `thumbT` (instante representativo declarado en el estilo; p. ej. cuando el texto ya entró) a 270x480 → `media/video/miniaturas/<estilo>.webp` (~8–15 KB c.u. **[H]**; 34 estilos ≈ 0,3–0,5 MB). Reutiliza el camino de render (un cuadro = `frame(t)` + `canvas.toBlob`) o, más simple, un MP4 de 1 s y `scripts/video-frames.mjs` (ya existe [V]: extrae PNG por instante).
- **Determinismo**: la miniatura se genera con semilla fija; el test compara el hash del cuadro (el motor ya expone huellas FNV de cuadros, `VideoResult.hashes` [V]) contra `catalogo.json`; si cambia el estilo, el hash cambia y la miniatura se regenera (falla CI si no se actualizó).
- **Clips cortos (opcional, fase 2)**: MP4 de 2 s a 270x480 por estilo ≈ 40–70 KB c.u. **[H]** (1,5–2,5 MB en total): solo si el peso del vsix lo permite; por defecto, clip bajo demanda.
- **`catalogo.json`** (generado de los JSON de estilo + definiciones de formato): `{id, nombre, usos, redes, aspectos, formatoNativo, costo, miniatura, fuentes[], genero, duraciones}`; lo consumen la galería, el skill y el contrato del agente (una sola fuente de verdad).

---

## 4. Catálogo de animación

Toda animación = función pura de `t` (`p = span(t, t0, t0+dur)`; `ease` de la lista). Nombre · parámetros · efecto de sonido que dispara por defecto · estilos con los que calza.

### 4.1 Curvas (`ease`)
`linear · in · out · inOut · outCubic · outExpo · outBack` (ya existen [V]) + nuevas: `spring(zeta, omega)` (analítico: `1 − e^(−ζωt)(cos(ωd t) + …)`, sin estado), `elastic`, `outBounce`, `steps(n)` (stop-motion), `snap` (rápido-lento-rápido).

### 4.2 Entradas
| Nombre | Params | Sonido | Calza con |
|---|---|---|---|
| `fundido` | dur | — | editorial, vidrio, suizo |
| `deslizar` | dir, dist, ease | whoosh-suave | todos |
| `pop` (escala con rebote) | de, ease=outBack | pop | bloque-viral, neobrutalista, bento, pixel |
| `escala-suave` | de, dur | — | editorial, vidrio |
| `mascara` (revelado con barrido) | dir, dur | whoosh | suizo, periódico, editorial |
| `maquina` (carácter a carácter) | cps, cursor | type | terminal, pixel, periódico |
| `palabra` (una a una) | retardo, peso | pop | bloque-viral, subtítulos |
| `letra` (stagger por letra) | retardo, dir | tick | neón, suizo |
| `trazo` (dibujado por longitud) | dur | marker | pizarra, diagrama, matemático |
| `caida` (cae con rebote) | alto, ease=outBounce | thud | neobrutalista, cómic |
| `giro` (flip 3D simulado) | eje, ang | whoosh | 3D, bento |
| `glitch` (entra con cortes y RGB) | semilla, int | glitch | vhs-crt, neón |
| `sello` (golpe + sacudida) | escala, sacudida | hit | neobrutalista, cómic, anuncio |
| `contador` (cuenta hasta valor) | desde, hasta, dec | tick | dato, oferta |
| `crecer` (barra/arco) | dir | tick | gráfico, ranking |
| `corte` (instantáneo) | — | — | pixel, vhs, collage (stop-motion) |

### 4.3 Salidas
`fundido-fuera · deslizar-fuera · encoger · mascara-fuera · caida-fuera · glitch-fuera · corte` (espejo de las entradas; si falta, el estilo decide; la última escena no sale salvo `fundido-a-fondo`).

### 4.4 Énfasis (sobre un elemento ya visible)
| Nombre | Params | Sonido | Uso |
|---|---|---|---|
| `pulso` | amp, veces | pop | botones, precio |
| `sacudida` | amp, hz | hit | alerta, impacto |
| `resaltado` (marcador que barre) | color, dur | marker | palabra clave |
| `subrayado` (se traza) | color, grosor | marker | editorial, suizo |
| `brillo` (resplandor pulsante) | color, hz≤3 | shimmer | neón, premium |
| `zoom-golpe` | amp | hit | cambio de ritmo |
| `destello` (flash blanco corto) | dur | rise | gancho, cierre |
| `oscilar` | amp, hz | — | mascota, collage |

### 4.5 Transiciones entre escenas (con 2 lienzos fuera de pantalla)
| Nombre | Params | Costo | Calza con |
|---|---|---|---|
| `corte` | — | nulo | todos (ritmo rápido) |
| `fundido` | dur | bajo | editorial, vidrio |
| `deslizar` (empuja) | dir | bajo | todos |
| `cortina` (wipe lineal/diagonal) | ang | bajo | suizo, noticias |
| `iris` (círculo) | centro | bajo | cómic, pixel |
| `persianas` (barras) | n, dir | bajo | periódico, suizo |
| `zoom-a-traves` | amp | medio | 3D, producto, lanzamiento |
| `whip-pan` (barrido con desenfoque direccional) | dir | medio | anuncio, neobrutalista |
| `flash` (blanco) | dur | bajo | anuncio, neón |
| `glitch-rgb` | semilla | medio | vhs-crt, neón |
| `pixelar` (mosaico creciente) | bloque | medio | pixel, terminal |
| `disolver-ruido` (umbral de `noise2`) | escala, semilla | medio | papel, risografía |
| `rasgado` (borde irregular por ruido) | dir | medio | collage, periódico |
| `tinta` (mancha que cubre) | semilla | medio | editorial, risografía |
| `cinta-vhs` (tracking vertical) | — | medio | vhs-crt |
Duraciones típicas 0,2–0,6 s; con transiciones la escena A y B se dibujan ambas durante `dur` (≈ doble costo solo en esos cuadros).

---

## 5. Catálogo de sonido

Hoy: música chiptune por semilla con 4 ánimos (`tranquilo/alegre/tenso/epico`) y 5 efectos (`whoosh/pop/tick/rise/hit`), mezcla con ducking + limitador [V: `pradera-audio.js`]. Primitivas ya presentes: `tone` (onda cuadrada/triangular), `noiseHit`, `kick`. Todo se calcula con aritmética pura y semilla: misma semilla ⇒ mismas muestras. **Política: solo síntesis propia o dominio público/CC0 verificado; cero música de terceros, cero muestras.**

### 5.1 Géneros de música procedural (`musica.genero`)
Nuevas voces sintéticas necesarias (una vez): onda sinusoidal/triangular/sierra con envolvente ADSR, FM de 2 operadores (timbre "Rhodes/campana"), filtro paso-bajo/pasa-banda de un polo (modulable), ruido blanco/rosa filtrado, reverb simple (combs + allpass, determinista), saturación suave. Estructura común: intro (1–2 compases) → cuerpo → clímax opcional → outro, **ajustada a la duración del video** (`PA.music(spec, segundos)` ya recibe segundos) y con `alBeat` opcional.

| `genero` | Descripción de la síntesis | BPM | Energía | Calza con (estilos/usos) |
|---|---|---|---|---|
| `chiptune` (existe) | cuadrada/triángulo, arpegios | 90–140 | todas | pixel, terminal, retro |
| `lofi` | acordes de 7ª con FM tipo piano eléctrico, bajo sinusoidal, batería suave con swing 58–62 %, crepitar de vinilo (ruido disperso), filtro paso-bajo | 70–88 | baja | editorial, pizarra, explicativo, narrado |
| `corporativo` | plucks brillantes en pentatónica mayor, pad suave, bombo 4x4 suave, palmas, ritmo de 16avos tranquilos | 98–112 | media | bento, vidrio, producto, LinkedIn |
| `epico` | tambores graves (seno con caída de tono + ruido), cuerdas = sierra filtrada + vibrato, crescendos con ruido, "risers" | 80–100 | alta | logros, lanzamiento, cierre |
| `synthwave` | bajo de sierra en 16avos, arpegios, caja con reverb "gated", pads, ritmo 4x4 | 100–118 | media-alta | neón, vhs-crt, tecnología |
| `percusion-anuncio` | bombo + palmas + hi-hat, "snaps", "drops" y paradas, golpe en el precio; muy rítmica y corta | 118–128 | alta | oferta, neobrutalista, comic, gancho |
| `ambiente` | drones largos con filtro lento, campanas FM dispersas, sin ritmo | libre | baja | diagrama, mapa, explicativo, meditativo |
| `tension` (el "tenso" actual ampliado) | notas cortas, pulso grave | 100–120 | media | noticia/alerta, problema-solución |

Parámetros: `genero`, `energia` (baja|media|alta: capas activas), `bpm`, `tono` (0–11), `semilla`, `ganancia`, `duck` (baja sola bajo la voz, ya existe). Salida: pico < 0,9 (limitador existente).
Riesgo **[H]**: la síntesis pura suena a "MIDI" si no se cuida: usar swing, variación por compás con la semilla, filtros con envolvente, estéreo y reverb. Presupuesto de tiempo: los bucles de muestras a 48 kHz × 30 s × 2 canales con filtros pueden tardar segundos; medir (hoy el chiptune ya lo hace en la misma página).

### 5.2 Biblioteca de efectos (`sfx`), sincronizables a eventos
Cada animación (§4) y cada formato declara `evento → tipo`; el kit del estilo traduce a un sonido. Los efectos se disparan automáticamente en `window.pradera.audio()`.

| Efecto | Síntesis | Evento típico |
|---|---|---|
| `whoosh` / `whoosh-suave` / `whoosh-pesado` (existe + 2 variantes) | ruido con barrido de filtro | transición, entrada deslizar |
| `pop` (existe) | seno corto con caída de tono | aparece palabra/tarjeta |
| `tick` (existe) | clic corto | contador, flecha |
| `rise` (existe) | barrido ascendente + ruido | antes de un golpe |
| `hit` (existe) | golpe grave + ruido | remate, precio |
| `type` | clic de tecla (ruido filtrado corto, tono por semilla) | máquina de escribir, terminal |
| `thud` | seno grave corto | caída, sello |
| `impact-cine` | sub-grave + cola de ruido | título épico |
| `glitch` | ruido troceado + bitcrush | glitch, RGB |
| `swipe` / `snap` | chasquido de ruido paso-alto | carrusel, cambio |
| `marker` | ruido filtrado modulado | trazo, subrayado |
| `paper` | ruido bandpass con envolvente irregular | collage, periódico |
| `ding` / `chime` | FM campana (no imitar tonos de notificación de marcas) | éxito, notificación genérica |
| `ka-ching` | campana + tintineo sintetizado, genérico | precio, venta |
| `shimmer` | arpegio agudo con reverb | brillo, premium |
| `riser-inverso` | cola de reverb invertida | antes del gancho/CTA |
| `beep-cuenta` | seno corto 880 Hz | cuenta regresiva |
| `error` | zumbido corto | problema, alerta |
| `shutter` | dos clics + ruido | foto/captura |
| `clap` / `kick` / `hat` / `snare` | percusión sintética (reuso de `kick`) | solo desde música/anuncio |

Kits por estilo (mapa evento→tipo): `seco` (neobrutalista), `chip` (pixel/terminal), `suave` (editorial/vidrio), `papel` (collage/periódico), `neon` (synthwave), `cine` (épico). `sfx:"auto"` usa el kit del estilo; `sfx:"off"` silencio.
Validación: ampliar `SFX_TYPES` en `pradera-audio.js` y `src/runner/video.ts:44` a la vez (hoy son listas espejo; una prueba debe verificar que coinciden).
Mezcla: nivel de efectos relativo a voz/música, ducking sobre voz y limitador existentes. Sincronía con alBeat: los efectos de corte se alinean al pulso.

Alternativa libre si hiciera falta una muestra real: Kenney (audio CC0, https://kenney.nl/support según nuestro documento previo [V en `docs/estilos-diseno.md`]); no se recomienda para el lote 1 (peso y mezcla de estilos).

---

## 6. Formatos de anuncio de marketing

Estructura = lista de escenas de un guion; cada una con duración, formato, datos, transición e intención. Duraciones por red (fuentes: blogs de publicidad, no documentación oficial **[H]**; consultadas 2026-11-16: https://www.krumzi.com/blog/how-long-should-a-video-ad-be · https://fluxnote.io/guides/how-long-should-video-ads-be · https://adcreate.com/blog/video-ad-length-format-guide): YouTube bumper = 6 s exactos (acuerdo entre fuentes **[V]**); TikTok/Reels 9–15 s para audiencias frías, 15–30 s funciona mejor para Reels, y datos de TikTok Creative Center citan 21–34 s para los anuncios top (discrepan); el gancho se juega en los primeros 2–3 s (consenso). LinkedIn: 4:5/1:1 con subtítulos incrustados, 15–45 s **[H: sin guía oficial]**. Recomendación: **6 s** (recordación, 1 idea), **15 s** (estándar redes), **30 s** (explicación/producto/testimonio).

| # | Formato | Escenas (15 s tipo) | Formatos usados | Datos clave | Sonido | Zona segura |
|---|---|---|---|---|---|---|
| A1 | **Gancho de 3 s** (+ continuación) | 0–3 s gancho; 3–15 s desarrollo | `gancho` → cualquiera | `frase` (≤7 palabras), `promesa` | `rise` + `hit` en 0,0–0,3 s | todo texto en `universal-9x16` |
| A2 | **Problema–solución** | 0–3 problema (tensión) · 3–9 solución · 9–15 CTA | `problema-solucion`, `beneficios`, `cta` | `problema`, `solucion`, `prueba?` | `tension`→`corporativo`, `error`→`ding` | idem |
| A3 | **Oferta con precio y cuenta regresiva** | 0–3 gancho · 3–8 producto · 8–12 precio tachado→nuevo · 12–15 contador + CTA | `gancho`, `ficha-producto`, `oferta`, `cta` | `precioAntes`, `precioAhora` (CLP), `descuento`, `hasta`, `condiciones` | `percusion-anuncio`, `ka-ching`, `beep-cuenta` | precio y CTA centrales; condiciones legibles |
| A4 | **Antes / después** | 0–3 antes · 3–5 transición · 5–11 después · 11–15 CTA | `antes-despues`, `cta` | `antes`, `despues`, `resultado` | `whoosh`+`hit` en el revelado | idem |
| A5 | **Testimonio** | 0–2 gancho · 2–11 cita con nombre/cargo · 11–15 CTA | `cita`/`testimonio`, `cta` | `cita` (≤140 car.), `autor`, `cargo`, `resultado?` | `ambiente`/`lofi`, `chime` | idem; subtítulos si va voz |
| A6 | **Lista de beneficios** | 0–3 gancho · 3 beneficios x 3 s · CTA | `gancho`, `lista`/`beneficios`, `cta` | `beneficios[3]` (≤6 palabras c/u) | `corporativo`, `pop` por ítem | idem |
| A7 | **Lanzamiento de producto** | 0–3 intriga · 3–9 revelado (`zoom-a-traves`) · 9–13 3 atributos · 13–15 fecha + CTA | `gancho`, `lanzamiento`, `bento`, `cta` | `producto`, `atributos[3]`, `fecha` | `epico`/`synthwave`, `impact-cine` | idem |
| A8 | **Llamada a la acción final** | 2–3 s al cierre de cualquier video | `cta` | `texto`, `accion` (botón dibujado), `donde` (usuario, web) | `rise`+`hit`, `ding` | botón dentro de `seguro`, nunca bajo el área de descripción |

Plantillas de 6/15/30 s: cada formato A* trae `variantes: {6: …, 15: …, 30: …}` con escenas recortadas (6 s = gancho + 1 idea + CTA; 30 s añade prueba/detalle).

Ejemplo de guion (A3, 15 s; texto de muestra, no un anuncio real):
```json
{ "version":1, "aspecto":"9:16", "estilo":"neobrutalista", "red":"reels",
  "audio":{ "musica":{"genero":"percusion-anuncio","energia":"alta","semilla":7}, "sfx":"auto" },
  "subtitulos":{ "modo":"frase", "posicion":"seguro-inferior" },
  "escenas":[
    { "formato":"gancho","dur":3,"datos":{"frase":"¿Pagas de más por *tu café*?"},"transicion":{"tipo":"whip-pan","dur":0.25} },
    { "formato":"ficha-producto","dur":4,"datos":{"nombre":"Café de grano 1 kg","atributos":["Tostado local","Sin aditivos"]},"transicion":{"tipo":"deslizar"} },
    { "formato":"oferta","dur":5,"datos":{"precioAntes":14990,"precioAhora":9990,"descuento":33,"hasta":"domingo 23:59","condiciones":"Stock limitado. Precio final con IVA incluido."} },
    { "formato":"cta","dur":3,"datos":{"texto":"Pídelo hoy","accion":"Ver oferta","donde":"tutienda.cl"} } ] }
```
Legalidad en Chile **[H: no verificado hoy; revisar con Mia/Kaguya]**: la normativa de consumo pide precio total/final y que las ofertas indiquen condiciones y plazo. Por eso el formato `oferta` EXIGE `hasta` y `condiciones` y muestra "precio final con IVA" cuando se le indica; sin ellos, `validarGuion` falla con mensaje claro. La cuenta regresiva es dibujada (valor calculado al generar), no un reloj en vivo: debe decirlo la plantilla.

---

## 7. Restricciones: fuentes, licencias, determinismo, peso

### 7.1 Tipografías (licencia verificada hoy en `github.com/google/fonts`: existe `OFL.txt` en `ofl/<familia>/`; sin "Reserved Font Name" en la cabecera salvo lo indicado)
| Familia | Uso | Licencia | TTF original (KB) | Nota |
|---|---|---|---|---|
| Anton | display condensado (subtítulo viral, titular) | OFL [V] | 171 | subconjuntar |
| Bebas Neue | titulares | OFL [V] | 61 | |
| Archivo Black | neobrutalista | OFL [V] | 91 | |
| Space Grotesk (variable) | suizo/UI | OFL [V] | 137 | |
| Space Mono (Regular+Bold) | mono retro | OFL [V] | 99+98 | |
| JetBrains Mono (variable) | código | OFL [V] | 187 | |
| Instrument Serif (+Italic) | editorial | OFL [V] | 70+72 | |
| Caveat (variable) | manuscrita/pizarra | OFL [V] | 404 | pesada: subconjuntar y fijar 2 pesos |
| Bangers | cómic | OFL [V] | 93 | |
| Permanent Marker, Special Elite | marcador / máquina | Apache-2.0 [V: `LICENSE.txt` en `apache/`] | — | permitida; incluir texto de licencia |
Descartadas: **Press Start 2P** (OFL con Reserved Font Name "Press Start 2P": subconjuntar = versión modificada → habría que renombrar; el repo ya tiene glifos 5x7 propios); **DM Serif Display** (cabecera menciona RFN; usar Instrument Serif); **Inter** (877 KB variable; el rol `sans` del sistema cubre). Cualquier otra fuente: confirmar `OFL.txt` y RFN antes de empaquetar.
Empaquetado: subconjunto Latin + Latin-1 + signos (ñ, ¿, ¡, tildes, € $ %) con `pyftsubset`/fonttools → woff2; **≈10–40 KB c.u., total ≈ 0,3–0,6 MB [H: estimado, medir]**; guardar `OFL.txt`/`LICENSE.txt` junto a cada archivo (`media/fonts/LICENSES/`), exigido por las licencias; no vender las fuentes por separado.
Determinismo de tipografía: HOY `display` = `Impact…Arial Black…` del sistema (`pradera-video.js:503-509`): el mismo video sale distinto en macOS/Linux. Con fuentes empaquetadas queda idéntico entre equipos (ganancia colateral). Las fuentes se cargan por `FontFace` desde bytes y se espera `fonts.load()` antes de `setup` (si falla la carga, error claro; nunca caer en silencio a otra fuente).

### 7.2 Otras restricciones
- Sin logos, marcas, personajes ni arte de terceros; sin imitar interfaces de redes (la «publicación» y el carrusel usan forma propia); imágenes solo del usuario o de su conexión de imágenes (`medios_generar`/conexión de imagen existente); el campo `marca.logo` es ruta de archivo del usuario.
- Determinismo por cuadro: nada de `Date.now`, `Math.random`, `requestAnimationFrame`, `setTimeout`, animaciones CSS; todo azar con `PV.rng`/`hash2`/`noise2`; el contador de "hasta" se calcula al generar el guion; las fuentes de grano/ruido se desplazan con `hash2(cuadro, semilla)`. Prueba de huellas FNV ya existente (`hashFrames`).
- Mezcla de WebGL: **no es necesaria para el lote 1**. Si se adopta para VHS/vidrio/three.js: Chrome headless sin GPU puede exigir `--enable-unsafe-swiftshader` **[H]**; `VideoFrame(canvasWebGL)` requiere dibujar y codificar en el mismo turno (el bucle actual ya lo hace). Probar antes de comprometer.
- Peso del vsix hoy 13 MB (12,9–13 MB según versión [V]): este plan suma ≈ +1–2 MB (fuentes 0,3–0,6, miniaturas 0,3–0,5, JS ~0,15, estilos/catálogo ~0,05) **[H]**; three.js (~0,6 MB) quedaría para fase 2, solo si hay demanda.
- Rendimiento del render: el modo canvas es el único admitido. Costos estimados: 1080x1920 a 30 fps con texto y formas ≈ las 4 escenas actuales; grano/viñeta añaden 1–2 dibujos de pantalla completa por cuadro; transiciones duplican esos cuadros; `blur`/`shadowBlur` grandes son lo más caro **[H: medir con `scripts/` antes de adoptar]**. Meta de diseño: ≤ 3 min de render por video de 30 s en un equipo medio **[H]**.

---

## 8. Recomendación ordenada

### Lote 1 (≈ 10 estilos + arquitectura mínima; incluye 5 formatos de anuncio)
**Arquitectura mínima** (todo Canvas 2D, sin WebGL): `guion.html` + `pradera-layout.js` (aspectos y zonas seguras) + `pradera-anim.js` (entradas/énfasis del §4 marcados bajo/medio) + efectos (grano, viñeta, scanlines) y transiciones (corte, fundido, deslizar, cortina, flash, whip-pan simple), hoy dentro de `pradera-anim.js` y `pradera-estilos.js` + `pradera-estilos.js` + registro de formatos + `pradera-capt.js` + fuentes empaquetadas (Anton, Archivo Black, Space Grotesk, Instrument Serif, JetBrains Mono, Space Mono) vía `FontFace` + `validarGuion` + `catalogo.json` + miniaturas generadas + 3 géneros musicales nuevos (`lofi`, `corporativo`, `percusion-anuncio`) y 8 efectos nuevos (`type`, `thud`, `swipe`, `marker`, `ding`, `ka-ching`, `beep-cuenta`, `shimmer`).

**Estilos del lote 1**: 
1. T1 Subtítulo viral · 2. T2 Bloque grande (migrado) · 3. D4 Dato grande (migrado) · 4. D7 Antes/después · 5. N12 Titular con cinta · 6. N14 Carrusel de puntos · 7. P16 Oferta + cuenta regresiva · 8. P15 Ficha de producto (lanzamiento) · 9. M27 Neobrutalista (piel) · 10. M28 Suizo (piel). Neón (M30) y terminal (C17) migran como pieles con coste bajo si sobra tiempo.
**Formatos de anuncio del lote 1 (5)**: A1 gancho, A3 oferta con cuenta regresiva, A4 antes/después, A6 lista de beneficios, A8 CTA final (A2 problema–solución y A7 lanzamiento caen en lote 2 porque necesitan `tension` y `epico`).
Por qué este orden: máximo cambio visible por mínimo código (pieles y formatos de texto/rectángulos), cubre los tres usos que más piden (anuncio, noticia, dato), todo en 2D determinista, y la galería puede mostrar 10 miniaturas desde el día 1.

### Lote 2
Estilos: C18 Editor/diff · D5 Gráfico animado · D6 Carrera de barras/ranking · E9 Diagrama · N13 Cita · M25 Bento · M26 Vidrio/mesh · M29 Editorial · M30 Neón · R20 VHS/CRT · R21 Periódico · T3 Máquina de escribir · N34 Línea de tiempo/cuenta regresiva · 3D31 Tarjetas en perspectiva (fase 1, 2D). Anuncio: A2 problema–solución, A5 testimonio, A7 lanzamiento. Sonido: `epico`, `synthwave`, `ambiente`, `tension` + resto de efectos. Evaluar WebGL (VHS en una pasada) tras medir SwiftShader. Subtítulos `karaoke` y sidecar `.srt`.

### Lote 3 (solo con demanda)
E8 Pizarra · E10 Matemático · E11 Isométrico · R22 Collage · R23 Risografía · N33 Mapa (con GeoJSON del usuario) · N32 Mascota (con diseñador) · 3D31 fase 2 (three.js) · R24 Cómic (mucha composición).

### Descartar (por ahora)
- Importar o depender de Remotion/HyperFrames/Manim (licencias o FFmpeg/Node 22/LaTeX; Pradera es sin ffmpeg y con vsix liviano).
- Música o efectos de terceros (incluso CC0) en el lote 1: la síntesis propia evita licencias y peso.
- Mapa con teselas/proveedores externos (sin red).
- Mascota con lip-sync fino (sin diseñador no justifica el costo).
- Imitar interfaces de redes sociales (política del repo).

---

## 9. Pruebas a escribir (sobre el arnés actual `test/*.ts`, `npm test`)

1. **Esquema/validación**: `validarGuion` rechaza guion sin `estilo`, formato desconocido, estilo incompatible con formato, `escenas`>24, suma>120 s, `oferta` sin `hasta`/`condiciones`; autocorrige textos largos; mensajes en español claros.
2. **Catálogo coherente**: cada estilo del `estilos/*.json` valida contra esquema; sus fuentes existen en `media/fonts` con su archivo de licencia; todo formato tiene `ejemplo` válido; `catalogo.json` coincide con los archivos (generado en build; falla si está viejo).
3. **Determinismo**: renderizar 2 veces el mismo guion (mismo estilo, aspecto, semilla) → huellas FNV iguales en cuadros primero/medio/último (`VideoResult.hashes`) y misma huella de audio (`audio.hash`).
4. **Un test por estilo del catálogo** (humo): renderizar su formato nativo con `ejemplo` a 1 s a 270x480; sin errores de página, modo `canvas` (nunca `dom`), cuadro no vacío (varianza de píxeles > umbral), y huella igual a la de `catalogo.json` (miniatura vigente).
5. **Aspectos**: para cada formato × {9:16, 1:1, 4:5, 16:9} el render no falla y el texto no se sale del lienzo (medir con `measureText` en modo prueba).
6. **Zonas seguras**: instrumentar `S.texto`/`S.caja` en modo prueba para registrar rectángulos de texto; ningún rectángulo de texto crítico cae fuera de `L.seguro` del perfil (universal, tiktok, reels, shorts, linkedin).
7. **Contraste**: texto sobre fondo ≥ 4,5:1 por estilo (misma función de contraste que `src/theme.ts` ya usa [V: `fixContrast`]).
8. **Fuentes**: cada familia empaquetada carga con `FontFace` offline (sin peticiones de red: el contador de `blocked` queda en 0); glifos ñ á é í ó ú ¿ ¡ $ % existen en cada subconjunto; si falta un glifo, falla.
9. **Transiciones**: para cada transición, `p=0` = escena A idéntica y `p=1` = escena B idéntica (huella), y es función pura de `t`.
10. **Subtítulos**: con duraciones de voz simuladas, cada palabra entra en `at + voz*w0` ±1 cuadro; suma de marcas = duración de la frase; `.srt` bien formado.
11. **Audio**: por género, misma semilla ⇒ misma huella; pico < 0,9; duración = la del video; la lista de `SFX_TYPES` de `pradera-audio.js` y `src/runner/video.ts` coincide; cada animación declara un tipo de efecto existente.
12. **Peso**: `npm run package` → el `.vsix` no supera 15 MB (hoy 13) y `media/fonts` + `miniaturas` ≤ 1,5 MB; CI falla si crece más.
13. **Seguridad**: el parser de expresiones del estilo matemático (si se hace) rechaza identificadores fuera de lista blanca; el reproductor no hace peticiones fuera de las permitidas (`blocked` vacío); `marca.logo` solo acepta rutas bajo carpetas del usuario y extensiones de imagen.
14. **Agente**: dado un brief y el `catalogo.json`, el flujo `video-guion` produce un guion que valida (con LLM simulado en el arnés); el skill y el contrato mencionan los mismos ids que el catálogo (generado, no copiado).

---

## 10. Riesgos e incógnitas

- Todo lo de rendimiento (grano, `shadowBlur`, blur, WebGL headless) son estimaciones: medir con un render de 15 s por técnica antes de fijar el catálogo.
- Las cifras de zonas seguras, duraciones por red y "qué rinde" vienen de blogs de terceros que discrepan; son defaults editables por red, no verdades oficiales. Verificar con vista previa en cada app.
- Los links de referencia no marcados ✔/[V] (3Blue1Brown/Manim, Wikipedia de géneros, etc.) no se abrieron hoy: inspiración de look únicamente.
- No se leyó el código de `webview/` ni de `src/panel.ts`: la integración de la galería es una propuesta de UI; el costo real depende de cómo está armado el panel.
- Fuentes: tamaños en KB son de los TTF originales; el peso final con woff2 subconjuntado es estimado.
- El cumplimiento del formato `oferta` con la norma de consumo chilena debe revisarlo legal antes de ofrecerlo como plantilla.
- La sincronía de subtítulos con voz del sistema es aproximada (±0,15 s).

## 11. Plan B

Si hay que recortar a una sola entrega: **`guion.html` + layout/zonas seguras + 4 pieles (bloque-viral, neobrutalista, suizo, neón) + formatos `gancho`, `oferta`, `lista`, `cta`, `dato` + transiciones corte/fundido/deslizar/flash + géneros `corporativo` y `percusion-anuncio` + subtítulos por frase**, con fuentes Anton, Archivo Black, Space Grotesk. Sin galería: el catálogo se expone por el skill y el contrato del agente, y las miniaturas se generan solo en un `README` de documentación. Eso da anuncios con estilo, en 9:16 y 1:1, sin tocar el codificador.

## Fuentes (consultadas 2026-11-16)
- HyperFrames: https://github.com/heygen-com/hyperframes · Motion Canvas: https://github.com/motion-canvas/motion-canvas · Remotion: https://github.com/remotion-dev/remotion · Manim Community (no abierto): https://github.com/ManimCommunity/manim
- Mapa de herramientas de video con agentes: https://autoae.online/blog/how-coding-agents-make-videos-2026 · HyperFrames vs Remotion: https://www.wireflow.ai/blog/hyperframes-vs-remotion
- Formatos y tendencias (blogs, orientación): https://ltx.studio/blog/short-form-video · https://opus.pro/blog/short-form-video-trends-reshaping-creator-marketing-2026
- LinkedIn video (blogs): https://www.opus.pro/blog/linkedin-video-caption-subtitle-best-practices · https://www.visla.us/blog/guides/linkedin-video-in-2026-whats-working-and-how-to-make-it/ · https://ligosocial.com/blog/linkedin-video-post-best-practices
- Zonas seguras (terceros): https://www.tella.com/help/editing/social-safe-zones · https://flixier.com/help/safe-zones-for-social-media · https://www.trymypost.com/blog/platform-aspect-ratios-safe-zones-2026
- Duración de anuncios: https://www.krumzi.com/blog/how-long-should-a-video-ad-be · https://fluxnote.io/guides/how-long-should-video-ads-be · https://adcreate.com/blog/video-ad-length-format-guide · https://billo.app/blog/youtube-bumper-ads/
- Licencias de fuentes: https://github.com/google/fonts (carpetas `ofl/<familia>/OFL.txt` y `apache/<familia>/LICENSE.txt`, descargadas 2026-11-16)
- Previo del repo: `<repo>/docs/estilos-diseno.md` (secciones C y D)

---

## Estado de implementación (0.15.0, lote 1)

Hecho: `escenas/guion.html` + `pradera-{layout,anim,capt,estilos,formatos}.js`; 10 estilos en `media/video/estilos/*.json`; 11 formatos (`formatos.json` + `pradera-formatos.js`); 5 anuncios de 6/15/30 s (`anuncios.json`); `src/runner/guion.ts` (validar, compilar, anuncios, imágenes del usuario); 3 géneros de música y 8 efectos nuevos (`pradera-audio.js`, efectos sumados a mano en una pista para que el audio sea idéntico entre renders); 6 fuentes OFL subconjuntadas (`media/fonts`, `fuentes.json`, `LICENSES/`); miniaturas y `catalogo.json` por `npm run catalogo`; cajón «Videos» (`webview/videoStudio.ts`); tarjeta/contrato/skill/esquema/3 plantillas; pruebas en `test/guiones.ts`.
Diferido: lote 2 y 3 de este documento, sidecar `.srt` desde la UI (la función `srtDeCompilado` existe), karaoke, comando de paleta «Pradera: Estilos de video» (se abre desde el botón «Videos»), vista previa de 3 s bajo demanda.
Decisiones: los 10 «estilos» del lote son pieles completas que aceptan cualquier formato (el formato nativo solo decide la miniatura); el aspecto fija el tamaño (por el lado corto, 1080) y `width` solo escala; todo se dibuja en coordenadas nativas; la cuenta regresiva de la oferta es dibujada (`cuenta`), el plazo real es `hasta`.

## Estado de implementación (0.16.0, lote 2)

Hecho: 7 formatos nuevos en `media/video/pradera-graficos.js` (se registran en `PV.formatos` como los del lote 1; `PV.fmt` comparte utilidades): `grafico-barras`, `grafico-linea`, `carrera-barras` (ranking que se reordena con rango suave), `bento` (3 a 6 celdas, plantillas distintas para pantalla alta y ancha), `problema-solucion` (cortina que revela la solución, `prueba` opcional), `testimonio` (cita + autor + cargo, foto tuya opcional, estrellas y resultado) y `lanzamiento` (cuenta atrás dibujada + revelación con rayos, eslogan, atributos y fecha). 5 pieles nuevas: `vidrio` (malla de color + tarjetas de vidrio esmerilado), `vhs-retro` (textura `vhs`: bandas de seguimiento, estela de color y ruido), `periodico` (fondo `columnas`), `neon` y `editorial`. 3 anuncios nuevos con variantes de 6/15/30 s: `anuncio-problema-solucion`, `anuncio-testimonio`, `anuncio-lanzamiento`. Los datos de los gráficos entran por el guion como arreglos paralelos (`etiquetas` y `valores`; en la carrera `periodos` y `series[{nombre, valores}]`) y `revisarDatosGrafico` (`src/runner/guion.ts`) los valida con mensajes accionables. Sidecar `.srt` junto al MP4 cuando el guion trae subtítulos (`escribirSrt`, lo llama el motor). 3 plantillas de flujo (`video-grafico-excel`, `video-anuncio-testimonio`, `video-anuncio-lanzamiento`). Paso 0: el signo pegado a una palabra resaltada ya no queda suelto («café?» y no «café ?») y el precio anterior tachado de la ficha usa texto más oscuro y una línea de la paleta que contrasta ≥ 4,5:1 con el fondo.
Sonido: se reutilizan los 4 géneros y los 8 efectos del lote 1 (los kits de cada piel); no se agregaron efectos nuevos porque ningún formato los pidió.
Diferido (sigue en el documento): C18 editor/diff, E9 diagrama, N13 cita en tarjeta aparte, T3 máquina de escribir, N34 línea de tiempo, 3D31 tarjetas en perspectiva, géneros `epico`/`synthwave`/`ambiente`/`tension`, subtítulos `karaoke`, WebGL para VHS (el efecto actual es Canvas 2D), lote 3.
Decisiones: la cuenta atrás de `lanzamiento` y los valores de los gráficos son dibujados (no un reloj ni datos en vivo); los textos de muestra del testimonio son ficticios y el skill prohíbe inventar personas o cifras; el efecto VHS copia el lienzo a uno auxiliar con contexto `willReadFrequently` (con el contexto por defecto Chrome cambiaba el redondeo del grano de los cuadros siguientes en la misma página).
