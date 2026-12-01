---
name: ElevenLabs
description: Voz natural, efectos de sonido, música y transcripción con una conexión ElevenLabs; narrar videos y mezclar música y efectos hechos con ella
triggers: elevenlabs, eleven labs, eleven, voz natural, voz realista, locucion, locutor, efecto de sonido, efectos de sonido, sfx, musica de fondo, componer musica, crear musica, transcribir, transcripcion, subtitular, voz a texto, speech to text
---
Una conexión de tipo «ElevenLabs» (Tools y MCP → Conexiones de IA → Agregar conexión → «Cloud · ElevenLabs») da cuatro cosas. La llave vive SOLO en el almacén cifrado del IDE (se pide en un cuadro seguro con el botón «Clave»): nunca va en una tarjeta, una plantilla, el historial ni un archivo; NUNCA la escribas en un flujo ni la pidas en el chat. Campos de la conexión (no secretos): «Voz» = id de la voz por defecto y «Modelo» = modelo de voz (por defecto `eleven_multilingual_v2`). Para saber el id de una voz: elevenlabs.io → Voces → el id de la voz.

1. VOZ — la tarjeta `voice` («Texto a voz») acepta esa conexión en `connection` (el id de la conexión). `voice` = id de la voz (si falta, la de la conexión). Sale mp3. Igual que con la voz del equipo: `mode:"lineas"` deja un audio por frase y `{archivos, duraciones, lineas, total}`; `mode:"texto"` un solo audio. Para narrar un video con `scene:"guion"`: pon `voz` en cada escena y en la tarjeta `video` `"narrar":"si","narrarCon":"<id de la conexión>"` (o pasa `voice:"{{steps.voz}}"` de una tarjeta `voice` previa; los audios deben ser tantos como escenas con `voz`, en orden).
   Cuando la conexión y la voz son entradas de la plantilla, decláralas con tipo: la conexión como `{"tipo":"conexion","clase":"voz"}` (música: `"clase":"musica"`) y la voz como `{"tipo":"voz","de":"<la entrada de la conexión>"}`. Así el panel del bot ofrece listas por nombre y la persona nunca escribe un id; el flujo recibe el id.
2. EFECTO DE SONIDO — tarjeta `eleven` con `op:"sfx"`: `{kind:"eleven", op:"sfx", connection?, text:"caja registradora, seco y corto", seconds?:0.5–30, path:"~/Pradera/audio/caja.mp3", saveAs:"fx"}` → `{archivo, duracion}`. Sin `seconds` lo decide el servicio.
3. MÚSICA — `op:"musica"`: `{text:"instrumental cinematográfico con motivo progresivo y espacio para narración", seconds:45, model:"music_v2_5", instrumental:"si", path:"~/…/musica.mp3"}` → `{archivo, duracion, proveedor, modelo, reutilizada}`. Usa `POST /v1/music?output_format=auto`. `seconds` admite 3–600; el prompt hasta 4100 caracteres. Pradera conserva un archivo por huella del pedido y reutiliza el resultado si se retoma el mismo trabajo. Usa siempre el `archivo` devuelto. No generes pistas nuevas por cada reintento del video. Si falla, detén esa tarjeta (`onError:"stop"`): explica el error real y conserva lo generado. Una alternativa debe respetar la preferencia del usuario; no sustituyas silenciosamente música ElevenLabs por síntesis local ni compres un plan.
4. TRANSCRIBIR — `op:"transcribir"`: `{file:"~/…/entrevista.mp3", language?:"es"}` → `{texto, idioma, palabras:[{texto, inicio, fin}]}` (segundos). El archivo se envía a ElevenLabs (avísalo si es privado).

Usar lo creado en un video (`scene:"guion"`, todo determinista y sin internet al renderizar):
- Música desde archivo: `"audio":{"musica":{"archivo":"~/…/musica.mp3","ganancia":0.25}}` (baja sola bajo la voz; si es más corta que el video se repite).
- Efectos desde archivo en un instante (segundos del video completo): `"audio":{"sfx":"off","efectos":[{"archivo":"~/…/caja.mp3","at":4.2,"ganancia":1}]}`. Hasta 40. Suenan tal cual y NO bajan la música. `"sfx":"off"` apaga los efectos sintetizados si quieres solo los tuyos.
- Orden: primero las tarjetas `eleven`/`voice`, después `video` con las rutas (`{{steps.fx.archivo}}` en un guion armado por texto, o rutas fijas).

Errores en español (ya vienen redactados; no muestres ni pidas la llave): 401 = llave mala o desactivada → volver a ponerla en «Clave»; 402/403 = el plan no incluye eso; 422 = datos (id de voz, texto); 429 = límite o cupo agotado → esperar. Cada llamada gasta cupo de la persona: no generes de a muchos ni repitas por gusto.

Video e imagen: en el índice de la referencia pública de API de ElevenLabs (2026-11) no aparece ningún endpoint de generación de video ni de imagen; no prometas esas tarjetas. Para imágenes usa una conexión «Imágenes» y para video el motor de Pradera (`video`).

## Elegir la voz por nombre (0.21)

En Tools y MCP → Conexiones de IA → la conexión ElevenLabs → «Mis voces guardadas», guarda nombre, ID e idioma una vez. Los nombres sobreviven a «Actualizar voces» y se combinan con el catálogo de la cuenta. No son claves. Las tarjetas aceptan el nombre guardado o el ID; si dos voces tienen el mismo nombre, selecciona su ID para distinguirlas.

En una plantilla declara `VOZ` como `{"tipo":"conexion","clase":"voz"}`, `VOZ_ID` como `{"tipo":"voz","de":"VOZ"}` y personajes `VOCES` como `{"tipo":"voces","de":"VOZ"}`. El panel muestra nombres y guarda IDs. En Homura, «Guardar perfil técnico de este bot» crea una plantilla personal con las elecciones actuales y música ElevenLabs; los demás bots conservan la suya. No inventes los nombres o IDs elegidos por la persona ni cambies el modo de publicación.

Para videos técnicos, el guion explica entrada → procesamiento → resultado, un ejemplo y límites; usa imágenes del modelo o una representación conceptual identificable. Las comparaciones animadas requieren unidades y bases comparables y distinguen cifras del proveedor de mediciones propias. Créditos y URLs van en `textoPost`, sin narrarlos ni agregar una placa de fuente.

Referencias oficiales consultadas para esta versión: https://elevenlabs.io/docs/api-reference/music/compose · https://elevenlabs.io/docs/overview/capabilities/music · https://elevenlabs.io/docs/api-reference/voices/search .
