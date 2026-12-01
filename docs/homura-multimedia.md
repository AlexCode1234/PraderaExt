# Perfil multimedia técnico (0.29.0)

En **Tools y MCP → Conexiones de IA → ElevenLabs → Mis voces guardadas**, agrega nombre, ID e idioma. El nombre se conserva al actualizar el catálogo y puede reutilizarse en las tarjetas. Las claves permanecen en SecretStorage.

En **bot → Entradas**, elige conexión, narrador y voces de personajes. **Guardar perfil técnico de este bot** crea una plantilla propia, conserva las entradas ajenas al perfil y no cambia otros bots. Configura música con la conexión ElevenLabs elegida, modelo `music_v2_5`, enfoque técnico y parada explícita ante errores. No cambia la decisión de revisión de publicaciones.

La dirección pide mecanismo, ejemplo y límites, imágenes pertinentes al asunto y gráficos animados con datos comparables. La fuente se conserva en el texto de publicación, sin narración ni placa final. La muestra editorial identifica las cifras de velocidad como afirmaciones del proveedor, no como un benchmark realizado por Pradera.

La música se guarda por huella del pedido, conexión, servidor y modelo. Dos llamadas simultáneas al mismo destino esperan el mismo turno y releen el caché antes de generar. Cada pedido devuelve su archivo propio, para que otra ejecución no cambie su contenido. Un fallo no activa síntesis local. Un cambio de prompt, duración, servidor o modelo implica otra generación.

## Comprobación local

- `npm run test:audio-preferencias`: alias, formularios, resolución al llamar TTS, contrato musical, reutilización y concurrencia, errores, aislamiento de perfiles y revisión de publicación.
- `npm run test:direccion-tecnica`: dirección, fuentes y rotación técnica.
- `npm run test:guion` y `npm run test:publicaciones`: regresiones puras relacionadas.
- `npm run typecheck` y `npm run build`: comprobación y empaquetado de código.

Son pruebas unitarias puras con dependencias simuladas. No demuestran llamadas al proveedor ni escucha real; esas comprobaciones se registran por separado en la evidencia de la muestra.

## Imagen conceptual de la muestra

`examples/guion-editorial/modelo-ia-conceptual.png` es una ilustración generada para este proyecto; representa un modelo conceptual, no una arquitectura propietaria ni un logo oficial. Prompt y procedencia: `examples/guion-editorial/modelo-ia-conceptual.prompt.txt`.

El render operativo admite `--audio-json <VoiceResult>` y `--musica <MP3>` para usar audio ya generado sin nuevas llamadas a servicios. La salida debe tener un prefijo nuevo y los audios de entrada otro prefijo. Conserva guion, subtítulos, hoja de contacto, WAV de revisión y evidencia junto al MP4.

## Evidencia operativa · 20 de noviembre de 2026

- Extensión 0.29.0 instalada y panel real abierto. Biblioteca de dos voces guardada desde la UI; Homura quedó con perfil propio, narrador y música ElevenLabs. Las preferencias personales y los IDs permanecen en el almacenamiento del usuario.
- Ejecución local `mwom7h5p1ow6`: seis líneas de narración, 41.899 s de voz, y música instrumental `music_v2_5`, 45.024 s. Se usó la conexión cifrada existente mediante el host de Pradera; no se exportó la clave.
- Muestra `2026-11-20-homura-tecnico-valeria-v4.mp4`: 47.134 s, 1280×720, 30 fps, 15,830,628 bytes. Imágenes y barras animadas, seis formatos, subtítulos y fuente únicamente en el post. Los renders de ajuste reutilizaron los audios generados.
- Todas las reglas medidas de la hoja pasan: 17 golpes de 2.23–3.07 s; ningún texto cortado, fuera de zona segura, bajo subtítulos o con contraste insuficiente. El analizador vuelve al mismo cuadro antes de medir y conserva la duración de voz real. WAV de revisión: estéreo 48 kHz, pico 0.8281, muestras saturadas 0 %.
- Evidencia completa y archivos multimedia en `~/Pradera/video-diario/`, junto a la muestra. Esto acredita una operación real y mediciones locales, sin sustituir la valoración de voz, música o estilo por el usuario. No se publicó contenido.

Pruebas puras relacionadas: 11 de audio/perfil, 20 de guion y medición, 4 de dirección técnica y 25 de publicaciones. Revisión independiente sin hallazgos concretos tras las correcciones. Comprobación de tipos y build aprobados; no se ejecutó suite de QA, Docker ni Postgres.
