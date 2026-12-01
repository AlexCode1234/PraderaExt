---
name: Sonido
description: Elegir música y efectos libres para un video (Openverse), descargarlos con su crédito, «escuchar» un audio antes de montar (tempo, golpes, secciones, cortes a compás) y colocar efectos en su instante exacto
triggers: sonido, sonidos, efecto de sonido, efectos de sonido, musica libre, musica sin copyright, sin derechos, openverse, creative commons, licencia, licencias, creditos, atribucion, descargar musica, escuchar, escuchar audio, analizar audio, tempo, bpm, ritmo, compas, a compas, golpes, beat, cortes, sincronia, espectrograma, forma de onda, silencios, subtitular, colocar efectos, pista de efectos
---
Tres tarjetas nuevas para que un video suene bien y para que la IA pueda «escuchar» antes de montar. Todo es opcional y se combina con el video (`scene:"guion"`, ver el skill «Video») y con ElevenLabs (skill «ElevenLabs»).

FLUJO: buscar → descargar → créditos
1. `sound` op `buscar`: `{kind:"sound", op:"buscar", q:"whoosh", tipo:"efecto"|"musica", licencia?:"comercial"|"cc0"|"cualquiera", duracionMax?:5, limit?:10, account?, saveAs:"sonidos"}` → lista de `{id, titulo, autor, licencia, version, url_licencia, atribucion, duracion, fuente, pagina, url, formato}`. Sin llave. Por defecto SOLO licencias que permiten uso comercial, y se descartan siempre las «sin derivadas» (ND): el video recorta y mezcla. `licencia:"cc0"` = solo dominio público (no pide crédito). Busca en inglés (casi todo está en inglés) y prueba 2 o 3 palabras.
2. `sound` op `descargar`: `{kind:"sound", op:"descargar", sonido:"{{steps.sonidos.0.id}}", path:"~/Pradera/sonidos", saveAs:"musica", writes:true}` → `{archivo, credito}`. El campo se llama `sonido` (el `id` de una tarjeta es el de la tarjeta). Baja el audio (máx. 25 MB; solo audio de verdad; no sigue redirecciones a otro servidor) y guarda al lado `<nombre>.credito.json` con título, autor, licencia, versión, enlace de la licencia, página de origen y el texto de atribución. Con `url` en vez de `sonido` no hay datos de licencia y queda marcado «origen desconocido».
3. `sound` op `creditos`: `{kind:"sound", op:"creditos", archivos:["{{steps.musica.archivo}}","{{steps.efecto.archivo}}"]}` (o `carpeta`) → `{texto, creditos, sinCredito, avisos, aviso, obligatorios}`. `texto` es el bloque listo para pegar en la descripción de la publicación; queda VACÍO si todo es CC0/dominio público. Si falta el crédito de un archivo, o hay uno NC/ND, viene en `aviso`: léelo a la persona.
Las vistas previas de Openverse suelen ser mp3 de calidad media: sirven para video corto; si la persona necesita calidad de estudio, dilo.

CUENTA «Openverse» (opcional): sin cuenta funciona con un límite de uso bajo (hasta 20 resultados por búsqueda). Si sale «Openverse está limitando las búsquedas (429)», espera lo que dice el mensaje o crea la cuenta (Tools y MCP → Cuentas → «Openverse»; id y secreto de cliente gratis, ahí mismo explica cómo). La tarjeta lleva solo el nombre de la cuenta en `account`; JAMÁS pongas un id, un secreto ni un token en la tarjeta o en el chat.

OBLIGACIONES POR LICENCIA (lenguaje llano)
- CC0 / dominio público: nada. Se puede usar, recortar y mezclar sin decir de quién es.
- CC BY: dar crédito (título, autor, licencia, enlace). CC BY-SA: crédito, y si publicas algo derivado del sonido debe ir con la misma licencia.
- NC (no comercial): NO sirve para videos de negocio, anuncios ni publicaciones promocionales. Solo con `licencia:"cualquiera"` aparece; avisa antes de usarlo.
- ND (sin derivadas): no se usa. No se puede recortar ni mezclar, y el video hace las dos cosas.
- Si dudas de una licencia, di que no estás seguro y ofrece CC0.
No es asesoría legal: si es para una marca grande, que alguien lo revise.

ESCUCHAR ANTES DE MONTAR — tarjeta `listen` (análisis LOCAL con el Chrome o Edge del equipo; no sube nada; hasta 10 min y 150 MB; acepta mp3, wav, m4a, ogg y la pista de un mp4/webm)
- `medir {file}` → `{duracion, canales, frecuencia, volumen:{integrado, pico}, silencios:[{de,a}], energia:[dB cada 0,5 s], brillo:[Hz cada 0,5 s], tempo:{bpm, confianza, fiable, aviso?, fase?}, golpes:[s], secciones:[{de,a,etiqueta:"bajo"|"medio"|"alto",cambio}]}`.
- `cortes {file | medida, cada:"golpe"|"compas"|"seccion", min?:1, max?:8}` → `{modo, cortes:[s], planos, aviso?}`: segundos donde cortar a compás con plano mínimo y máximo. Pasa `medida:"{{steps.medida}}"` si ya mediste, para no analizar dos veces.
- `sincronia {file | medida, cortes:[…]}` → qué tan a compás están unos cortes (distancia al golpe más cercano, % dentro de ±80 ms). Mira también `coincidenciaAlAzar`: con música muy densa casi todo «acierta». Con `planos` de un video propio o de referencia (`listen` op `planos`, detecta los cortes de imagen) se evalúa un montaje existente.
- `imagen {file, path}` → PNG con onda, espectrograma, golpes, secciones y regla de tiempo: úsalo cuando la IA tenga visión o la persona quiera verlo.
- `transcribir {file, connection?, language?}` → texto con tiempo por palabra y `eventos` (risas, aplausos…). ES LA ÚNICA operación que envía audio fuera del equipo (a ElevenLabs): dilo antes. Sin conexión ElevenLabs falla con un mensaje claro.
- `resumen {file, connection?}` → texto compacto para pasarle a una IA (duración, tempo y su confianza, secciones con tiempos, silencios, voz por tramos, puntos de corte). La voz solo entra si pones `connection`.
Cómo usarlo: medir primero; si `tempo.fiable` es true y la música es estable, corta con `cada:"compas"` o `"golpe"`; si no, usa `"seccion"` o `"golpe"` y dilo. Un guion de video toma los cortes como duración de cada escena.

EFECTOS EN SU INSTANTE — `listen` op `colocar`
`{kind:"listen", op:"colocar", efectos:[{"archivo":"~/Pradera/sonidos/pop.mp3","en":1.5,"ganancia":0.8},{"archivo":"~/Pradera/sonidos/ding.mp3","en_palabra":"oferta"}], palabras:"{{steps.transcripcion}}", path:"~/Pradera/audio/efectos.wav", writes:true}` → `{pista, duracion, entradas:[{archivo,en,dur,ganancia}]}`. Arma UNA pista WAV con cada efecto en su segundo. `en_palabra` ubica el efecto al empezar esa palabra de la transcripción (`"hola#2"` = la segunda vez; `desfase` mueve el instante, negativo = antes). La pista se usa en el video como archivo: `"audio":{"efectos":[{"archivo":"<pista>","at":0,"ganancia":1}]}` (o como `musica.archivo`). Hasta 200 efectos de 60 s o menos y una pista de 5 min como máximo.

LÍMITES HONESTOS (díselos a la persona)
- El tempo solo es confiable en música con pulso estable. Con `confianza` baja o `aviso`, el bpm es una estimación débil: no lo presentes como cierto.
- El volumen es una aproximación de LUFS (se mide sobre audio a 22 kHz), útil para comparar, no para entregar a un estándar.
- No describe timbre, instrumentos ni emoción: eso no se mide aquí.
- Las secciones son por cambios de energía y brillo; una canción pareja puede salir como una sola sección.
- Sin Chrome o Edge instalado, `listen` avisa y no corre (el video tampoco).
- La herramienta externa «earshot» (modelos locales de 1,1 GB) NO viene integrada ni se instala sola: es una opción de la persona.
